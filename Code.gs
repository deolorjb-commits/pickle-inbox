const INBOX_FOLDER_ID = '1pf2AGaN7VLbZgdkBiZssaj0wzcIjP11W';
const DONE_FOLDER_ID = '1_0J88NY4fPiMON9RBs4Qp7pba6gP1TEm';
const DEFAULT_PASSWORD = '696969';

function getStoredPassword_() {
  const props = PropertiesService.getScriptProperties();
  return props.getProperty('INBOX_PASSWORD') || DEFAULT_PASSWORD;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents || '{}');
    const action = data.action || 'submit';
    const stored = getStoredPassword_();

    if (action === 'verify') {
      if (data.password !== stored) {
        return jsonResponse_({ ok: false, error: '비밀번호가 맞지 않습니다.' });
      }
      return jsonResponse_({ ok: true });
    }

    if (action === 'changePassword') {
      if (data.currentPassword !== stored) {
        return jsonResponse_({ ok: false, error: '현재 비밀번호가 맞지 않습니다.' });
      }
      if (!data.newPassword || String(data.newPassword).trim().length < 4) {
        return jsonResponse_({ ok: false, error: '새 비밀번호는 4자 이상이어야 합니다.' });
      }
      PropertiesService.getScriptProperties().setProperty('INBOX_PASSWORD', String(data.newPassword));
      return jsonResponse_({ ok: true });
    }

    if (data.password !== stored) {
      return jsonResponse_({ ok: false, error: '비밀번호가 맞지 않습니다.' });
    }

    if (action === 'list') {
      const items = [];
      const collect = function(folderId, status) {
        const folder = DriveApp.getFolderById(folderId);
        const files = folder.getFiles();
        while (files.hasNext()) {
          const file = files.next();
          if (file.getMimeType() === 'application/vnd.google-apps.folder') continue;
          let text = '';
          try {
            text = file.getBlob().getDataAsString('UTF-8');
          } catch (_) {
            text = file.getName();
          }
          items.push({
            id: file.getId(),
            name: file.getName(),
            text: text,
            status: status,
            createdAt: file.getDateCreated().toISOString()
          });
        }
      };
      collect(INBOX_FOLDER_ID, 'pending');
      collect(DONE_FOLDER_ID, 'done');
      items.sort(function(a, b) {
        return a.createdAt < b.createdAt ? -1 : 1;
      });
      return jsonResponse_({ ok: true, items: items.slice(-50) });
    }

    if (action === 'submit') {
      const message = String(data.message || '').trim();
      if (!message) {
        return jsonResponse_({ ok: false, error: '내용을 입력해 주세요.' });
      }
      const now = new Date();
      const stamp = Utilities.formatDate(now, 'Asia/Seoul', 'yyyyMMdd_HHmmss');
      const fileName = stamp + '_task.txt';
      const folder = DriveApp.getFolderById(INBOX_FOLDER_ID);
      const file = folder.createFile(fileName, message, MimeType.PLAIN_TEXT);
      return jsonResponse_({
        ok: true,
        id: file.getId(),
        name: file.getName(),
        createdAt: now.toISOString(),
        status: 'pending'
      });
    }

    return jsonResponse_({ ok: false, error: '알 수 없는 요청입니다.' });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}
