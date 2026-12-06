package tgbot

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"

	"github.com/mymmrac/telego"
)

func TestOldTelegramBackupButtonsRefreshMenuWithoutUploading(t *testing.T) {
	for _, callback := range []string{"bkp", "get_backup"} {
		t.Run(callback, func(t *testing.T) {
			tb, calls := newScreenTgbot(t, false)
			setTestAdmins(t, 1)

			tb.renderScreen(1, tb.newScreen("main", "Old maintenance menu",
				[]telego.InlineKeyboardButton{tb.btn2("Backup", callback)}))
			old, ok := tb.screens().get(1)
			if !ok {
				t.Fatal("old maintenance menu was not displayed")
			}
			before := len(calls())
			tb.answerCallback(&telego.CallbackQuery{
				ID: "old-button", Data: callback, From: telego.User{ID: 1},
				Message: &telego.Message{MessageID: old.msgID, Chat: telego.Chat{ID: 1, Type: "private"}},
			}, true)

			got := calls()[before:]
			if countMethod(got, "sendDocument") != 0 || countMethod(got, "answerCallbackQuery") != 1 {
				t.Fatalf("old button made unexpected Telegram calls: %v", methods(got))
			}
			current, ok := tb.screens().get(1)
			if !ok || hasButton(current.rows, callback) || !hasButton(current.rows, cbBanLogs) {
				t.Fatal("maintenance menu still shows the backup action or lost its other actions")
			}
		})
	}
}

func TestScheduledTelegramReportIgnoresOldBackupSetting(t *testing.T) {
	_, calls := newScreenTgbot(t, false)
	t.Setenv("XUI_DB_FOLDER", t.TempDir())
	binFolder := t.TempDir()
	t.Setenv("XUI_BIN_FOLDER", binFolder)
	if err := os.WriteFile(filepath.Join(binFolder, "config.json"), []byte(`{"log":{}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	tb := initReportDB(t)
	setTestAdmins(t, 1)
	if err := database.GetDB().Create(&model.Setting{Key: "tgBotBackup", Value: "true"}).Error; err != nil {
		t.Fatal(err)
	}

	tb.SendReport()

	got := calls()
	if countMethod(got, "sendMessage") == 0 || countMethod(got, "sendDocument") != 0 {
		t.Fatalf("want a report without backup files, got %v", methods(got))
	}
}

func hasButton(rows [][]telego.InlineKeyboardButton, data string) bool {
	for _, row := range rows {
		for _, button := range row {
			if button.CallbackData == data {
				return true
			}
		}
	}
	return false
}
