package model

import "time"

// VelaNotice stores only display-safe event fields. Delivery never serializes the source event.
type VelaNotice struct {
	ID        uint64 `gorm:"primaryKey"`
	Kind      string
	Subject   string
	Detail    string
	InInbox   bool      `gorm:"index"`
	Dedup     string    `gorm:"uniqueIndex;size:64"`
	CreatedAt time.Time `gorm:"index"`
}

type VelaNoticeDelivery struct {
	NoticeID  uint64    `gorm:"primaryKey;autoIncrement:false"`
	Recipient int64     `gorm:"primaryKey;autoIncrement:false"`
	State     string    `gorm:"index:idx_vela_notice_pending,priority:1"`
	NextTry   time.Time `gorm:"index:idx_vela_notice_pending,priority:2"`
	Attempts  int
}

type VelaNoticeRead struct {
	NoticeID uint64 `gorm:"primaryKey;autoIncrement:false"`
	ViewerID int64  `gorm:"primaryKey;autoIncrement:false"`
	Deleted  bool   `gorm:"not null;default:false"`
}

type VelaNoticeSetting struct {
	Key   string `gorm:"primaryKey;size:64"`
	Value string
}
