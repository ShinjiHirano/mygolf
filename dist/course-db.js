// 端末内（IndexedDB）のコース登録。コース管理とプレイのトップで共有する。
const COURSE_DATABASE_NAME = 'fairway-atelier';
const COURSE_DATABASE_VERSION = 2;
let courseDatabasePromise;

function openCourseDatabase() {
  if (courseDatabasePromise) return courseDatabasePromise;
  courseDatabasePromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('このブラウザでは端末内コース登録を利用できません。')); return; }
    const request = window.indexedDB.open(COURSE_DATABASE_NAME, COURSE_DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('courses')) database.createObjectStore('courses', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('rounds')) database.createObjectStore('rounds', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('端末内コース登録を開けませんでした。'));
  });
  return courseDatabasePromise;
}

export async function databaseRead(storeName, key) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(storeName, 'readonly').objectStore(storeName).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function databaseReadAll(storeName) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(storeName, 'readonly').objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function databaseWrite(storeName, value) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).put(value);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function databaseDelete(storeName, key) {
  const database = await openCourseDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readwrite');
    transaction.objectStore(storeName).delete(key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

// 同じ名前の登録を見分けられるように、最後に更新した日時を表示する。
export function updatedLabel(record) {
  const at = new Date(record.updatedAt ?? record.createdAt ?? '');
  return Number.isNaN(at.getTime()) ? '更新日時は不明' : `更新 ${at.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
}
export const newestFirst = (a, b) => a.title.localeCompare(b.title, 'ja') || String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''));
