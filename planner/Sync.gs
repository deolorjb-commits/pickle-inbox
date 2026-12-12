/**
 * 일정 앱 PC·폰 동기화 서버 (Google Apps Script)
 * 1) script.google.com → 새 프로젝트 → 이 코드 전체 붙여넣기 → 저장
 * 2) 배포 → 새 배포 → 유형: 웹 앱 / 실행: 나 / 액세스: 모든 사용자 → 배포 → 권한 허용
 * 3) 나온 웹 앱 URL(.../exec)을 앱의 프로필 > PC·폰 동기화에 입력
 * 처음 사용한 동기화 키가 저장되며, 이후에는 같은 키만 허용됩니다.
 * 데이터는 내 Google Drive의 '일정관리_동기화_데이터.json' 파일에 저장됩니다.
 */
const FILE_NAME = '일정관리_동기화_데이터.json';

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return json_({ ok: true, app: 'planner-sync' });
}

function getFile_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('DATA_FILE_ID');
  if (id) {
    try { return DriveApp.getFileById(id); } catch (_) {}
  }
  const file = DriveApp.createFile(FILE_NAME, '{}', 'application/json');
  props.setProperty('DATA_FILE_ID', file.getId());
  return file;
}

function mergeMap_(a, b) {
  const out = Object.assign({}, a || {});
  Object.keys(b || {}).forEach(function (k) {
    const item = b[k];
    if (!item || !item.id) return;
    const cur = out[item.id];
    if (!cur || (item.updatedAt || 0) > (cur.updatedAt || 0)) out[item.id] = item;
  });
  return out;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const req = JSON.parse((e.postData && e.postData.contents) || '{}');
    const key = String(req.key || '');
    if (key.length < 4) return json_({ ok: false, error: '동기화 키는 4자 이상이어야 합니다.' });
    const props = PropertiesService.getScriptProperties();
    const saved = props.getProperty('SYNC_KEY');
    if (!saved) props.setProperty('SYNC_KEY', key);
    else if (saved !== key) return json_({ ok: false, error: '동기화 키가 맞지 않습니다.' });

    const file = getFile_();
    let stored = {};
    try { stored = JSON.parse(file.getBlob().getDataAsString('UTF-8') || '{}'); } catch (_) {}
    const inc = req.data || {};
    const pa = stored.profile || {}, pb = inc.profile || {};
    const merged = {
      tasks: mergeMap_(stored.tasks, inc.tasks),
      trees: mergeMap_(stored.trees, inc.trees),
      profile: (pb.updatedAt || 0) > (pa.updatedAt || 0) ? pb : pa,
    };
    file.setContent(JSON.stringify(merged));
    return json_({ ok: true, data: merged, serverTime: Date.now() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
