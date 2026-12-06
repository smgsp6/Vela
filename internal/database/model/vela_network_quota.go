package model

import "time"

// VelaNetworkQuota stores the local meter, its kernel checkpoint, and the
// separate inbound pause latch. There is one row per panel database.
type VelaNetworkQuota struct {
	ID        uint `gorm:"primaryKey;autoIncrement:false"`
	Enabled   bool
	Metering  bool
	Paused    bool
	Limit     int64
	ResetDay  int
	ResetTime string
	Period    string
	StartedAt time.Time
	BootID    string
	Interface string
	IfIndex   int
	RawSent   int64
	RawRecv   int64
	Sent      int64
	Recv      int64
}
