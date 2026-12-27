import readline from "node:readline";
import bcrypt from "bcryptjs";

const MIN_RECOMMENDED_LENGTH = 12;
const BCRYPT_COST = 12;

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(
        new Error(
          "Interactive TTY required so your password is not written to shell history. Run `npm run hash-password` in a terminal."
        )
      );
      return;
    }

    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (char) => {
      if (char === "\r" || char === "\n" || char === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        process.stdout.write("\n");
        resolve(value);
        return;
      }
      if (char === "\u0003") {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.removeListener("data", onData);
        process.stdout.write("\nCancelled.\n");
        process.exit(130);
      }
      if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
        return;
      }
      value += char;
    };

    stdin.on("data", onData);
  });
}

async function main() {
  const password = await promptHidden("Enter new MYLOG owner password (hidden): ");

  if (!password || password.length < MIN_RECOMMENDED_LENGTH) {
    console.error(
      `\nRefusing to hash a weak password. Use at least ${MIN_RECOMMENDED_LENGTH} characters (a 16+ character passphrase is recommended).`
    );
    process.exit(1);
  }

  const confirm = await promptHidden("Confirm password (hidden): ");
  if (password !== confirm) {
    console.error("\nPasswords do not match.");
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, BCRYPT_COST);
  console.log("\nAdd this to api/.env or your Vercel environment variables:");
  console.log(`MYLOG_OWNER_PASSWORD_HASH=${hash}\n`);
  console.log("Do not commit .env or paste this value into frontend code.");
}

main().catch((err) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.close();
  console.error(err.message);
  process.exit(1);
});
