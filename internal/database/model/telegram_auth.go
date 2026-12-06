package model

type TelegramLaunch struct {
	Digest    string `gorm:"primaryKey;size:64"`
	ExpiresAt int64  `gorm:"not null;index"`
}

type TelegramAdminSession struct {
	Digest     string `gorm:"primaryKey;size:64"`
	TelegramID int64  `gorm:"not null"`
	PanelID    int    `gorm:"not null"`
	ExpiresAt  int64  `gorm:"not null;index"`
}
