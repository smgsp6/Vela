package nodecert

import (
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"golang.org/x/crypto/acme"
)

func challengeHandler(domain, path, response string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		host := r.Host
		if name, _, err := net.SplitHostPort(host); err == nil {
			host = name
		}
		if strings.HasPrefix(host, "[") && strings.HasSuffix(host, "]") {
			host = host[1 : len(host)-1]
		}
		matches := strings.EqualFold(host, domain)
		if ip := net.ParseIP(domain); ip != nil {
			matches = ip.Equal(net.ParseIP(host))
		}
		if r.Method != http.MethodGet || !matches || r.URL.EscapedPath() != path {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = io.WriteString(w, response)
	}
}

func (s *Store) authorizeHTTP(ctx context.Context, client *acme.Client, authURL, domain string, challenge *acme.Challenge) error {
	select {
	case s.httpSlot <- struct{}{}:
		defer func() { <-s.httpSlot }()
	case <-ctx.Done():
		return errors.New("等待 80 端口验证超时")
	}

	path := client.HTTP01ChallengePath(challenge.Token)
	response, err := client.HTTP01ChallengeResponse(challenge.Token)
	if err != nil {
		return errors.New("无法生成 80 端口验证响应")
	}
	address := ":80"
	if os.Getenv("VELA_ACME_HTTP01_LOCAL_PROXY") == "1" {
		address = "127.0.0.1:8053"
	}
	listener, err := net.Listen("tcp", address)
	if err != nil {
		return errors.New("无法监听 80 端口，请检查端口是否占用，并确认 Vela 有监听权限")
	}
	server := &http.Server{
		Handler:           challengeHandler(domain, path, response),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       5 * time.Second,
		WriteTimeout:      5 * time.Second,
		IdleTimeout:       5 * time.Second,
		MaxHeaderBytes:    8192,
	}
	defer server.Close()
	go func() { _ = server.Serve(listener) }()
	if _, err := client.Accept(ctx, challenge); err != nil {
		return errors.New("Let's Encrypt 未接受 80 端口验证")
	}
	if _, err := client.WaitAuthorization(ctx, authURL); err != nil {
		return errors.New("80 端口验证失败，请确认所填域名或公网 IP 指向本机，且公网可访问 80 端口")
	}
	return nil
}
