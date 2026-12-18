const CHARACTER_DATA_PATH = "./characters.json";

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
  return characters.map((character) => ({ ...character, image: `assets/characters/chara_${character.ID}.png`, dormID: Math.floor(character.ID / 10) % 10 }));
}
