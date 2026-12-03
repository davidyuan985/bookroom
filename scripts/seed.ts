import { db } from "../src/server/db";
import { hashPassword } from "../src/server/security";
import { username, password, textField } from "../src/server/http";

async function seed() {
  const name = username.parse(process.env.ADMIN_USERNAME);
  const pass = password.parse(process.env.ADMIN_PASSWORD);
  if (pass === "CHANGE_TO_A_LONG_UNIQUE_PASSWORD")
    throw new Error("请替换环境示例中的管理员密码");
  const nickname = textField(60).parse(
    process.env.ADMIN_NICKNAME ?? "书房管理员",
  );
  const found = await db.user.findUnique({ where: { username: name } });
  if (found) {
    if (found.role !== "ADMIN" || found.disabled)
      throw new Error("该用户名已由普通成员或停用账号使用");
    console.info("管理员账号已存在");
    return;
  }
  await db.user.create({
    data: {
      username: name,
      passwordHash: await hashPassword(pass),
      nickname,
      role: "ADMIN",
    },
  });
  console.info("管理员账号已创建");
}
seed()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
