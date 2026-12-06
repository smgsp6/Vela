package entity

import "time"

type NetworkQuotaSettings struct {
	Enabled   bool   `json:"enabled"`
	Limit     int64  `json:"limit"`
	ResetDay  int    `json:"resetDay"`
	ResetTime string `json:"resetTime"`
}

type NetworkQuotaStatus struct {
	NetworkQuotaSettings
	Paused    bool      `json:"paused"`
	Available bool      `json:"available"`
	Interface string    `json:"interface"`
	Sent      int64     `json:"sent"`
	Recv      int64     `json:"recv"`
	StartedAt time.Time `json:"startedAt"`
	Problem   string    `json:"problem,omitempty"`
}

type NetworkQuotaChange struct {
	Action   string               `json:"action"`
	Settings NetworkQuotaSettings `json:"settings"`
}
