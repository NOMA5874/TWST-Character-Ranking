const CHARACTER_DATA_PATH = "./characters.json";
const CHARACTER_IMAGE_PATH = "assets/characters";

// 缓存每张图片的加载任务，避免重复启动预加载。
const imageLoadCache = new Map();

// 读取角色资料
export async function loadCharacters() {
  const response = await fetch(CHARACTER_DATA_PATH);

  if (!response.ok) {
    throw new Error("无法读取 characters.json");
  }

  const characters = await response.json();

  // 检查 JSON 格式
  if (!Array.isArray(characters) || characters.length === 0) {
    throw new Error("角色资料必须是非空数组");
  }

  // 检查必需字段及 ID 唯一性
  const ids = new Set();

  for (const character of characters) {
    const { ID, Name, Firstname } = character;

    if (!Number.isInteger(ID) || typeof Name !== "string" || !Name.trim() || typeof Firstname !== "string" || !Firstname.trim()) {
      throw new Error(`角色资料不完整：ID ${ID}`);
    }

    if (ids.has(ID)) {
      throw new Error(`发现重复角色 ID：${ID}`);
    }

    ids.add(ID);
  }

  // 生成运行时辅助字段
  return characters.map((character) => ({ ...character, image: `${CHARACTER_IMAGE_PATH}/chara_${character.ID}.webp`, dormID: Math.floor(character.ID / 10) % 10 }));
}

// 加载单张图片并缓存任务
function loadImage(imageSrc) {
  if (imageLoadCache.has(imageSrc)) {
    return imageLoadCache.get(imageSrc);
  }

  const promise = new Promise((resolve, reject) => {
    const image = new Image();

    image.decoding = "async";
    image.fetchPriority = "low";

    image.onload = async () => {
      try {
        if (typeof image.decode === "function") {
          await image.decode();
        }

        resolve(image);
      } catch (error) {
        reject(error);
      }
    };

    image.onerror = () => {
      reject(new Error(`图片加载失败：${imageSrc}`));
    };

    image.src = imageSrc;
  });

  imageLoadCache.set(imageSrc, promise);

  // 失败时清除缓存，允许后续重新尝试。
  promise.catch(() => {
    if (imageLoadCache.get(imageSrc) === promise) {
      imageLoadCache.delete(imageSrc);
    }
  });

  return promise;
}

// 后台预加载全部角色头像
export async function preloadCharacterImages(characters, concurrency = 4) {
  if (!Array.isArray(characters) || characters.length === 0) {
    return { loaded: 0, failed: 0 };
  }

  const queue = [...characters];
  let loaded = 0;
  let failed = 0;

  const workerCount = Math.min(Math.max(1, concurrency), queue.length);

  async function worker() {
    while (queue.length > 0) {
      const character = queue.shift();

      try {
        await loadImage(character.image);
        loaded++;
      } catch (error) {
        failed++;
        console.warn(error.message);
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return { loaded, failed };
}
