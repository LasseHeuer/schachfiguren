let connection;
export async function statistics(operation, value) {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("self-play-statistics", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("games", { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await connection;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("games", operation === "put" ? "readwrite" : "readonly");
    const store = tx.objectStore("games");
    const request = operation === "getAll" ? store.getAll() : store[operation](value);
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error);
  });
}
