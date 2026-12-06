package notifications

import (
	"fmt"
	"strconv"
	"time"
)

const loginFailurePeriod = 5 * time.Minute
const loginFailureThreshold = 5

type loginFailure struct {
	when time.Time
	id   string
}

type loginFailureWindow struct {
	recent   []loginFailure
	reported time.Time
}

func (s *Service) recordLoginFailure(kind, address, eventID string, at time.Time, p Preferences) (uint64, error) {
	if !enabled(p, kind) {
		return 0, nil
	}
	cutoff := at.Add(-loginFailurePeriod)
	s.failureMu.Lock()
	defer s.failureMu.Unlock()
	if s.failures == nil {
		s.failures = make(map[string]loginFailureWindow, 2)
	}
	window := s.failures[kind]
	recent := window.recent[:0]
	for _, prior := range window.recent {
		if prior.when.Before(cutoff) {
			continue
		}
		if eventID != "" && prior.id == eventID {
			return 0, nil
		}
		recent = append(recent, prior)
	}
	if len(recent) >= loginFailureThreshold {
		recent = recent[1:]
	}
	window.recent = append(recent, loginFailure{when: at, id: eventID})
	s.failures[kind] = window
	if len(window.recent) < loginFailureThreshold || window.reported.After(cutoff) {
		return 0, nil
	}
	detail := fmt.Sprintf("5 分钟内登录失败至少 %d 次", loginFailureThreshold)
	if kind == loginFailed {
		address = maskIP(address)
	}
	if address != "" {
		detail += " · 最近来源 " + address
	}
	id, err := s.recordNotice(kind, "", detail, strconv.FormatInt(at.UnixNano(), 10), at, p)
	if err == nil {
		window.reported = at
		s.failures[kind] = window
	}
	return id, err
}
