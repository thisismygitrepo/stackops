export const SHARES = {
  folder: { path: "devops network share-server", part: "share-folder", emoji: "🌐", title: "Share a folder", blurb: "A web page others can browse, download from and upload to." },
  terminal: { path: "devops network share-terminal", part: "share-terminal", emoji: "📡", title: "Share this terminal", blurb: "A terminal on this machine, opened in someone's browser." },
  send: { path: "devops network send", part: "send", emoji: "📤", title: "Send files", blurb: "Send files or text with a code, or share files by QR code.", explainer: "send-propose" as const },
  receive: { path: "devops network receive", part: "receive", emoji: "📥", title: "Receive files", blurb: "Enter a transfer code, scan a QR code or create one for the sender.", explainer: "receive-propose" as const },
  link: { path: "devops network share-temp-file", part: "temp-link", emoji: "⏳", title: "Share a temporary link", blurb: "Upload one file and get a link that works for a few days." },
  workspace: { path: "devops network vscode-share", part: "workspace", emoji: "💻", title: "Share this workspace", blurb: "A folder of this machine, opened in VS Code on another device." },
};
export const hashOf = (share: { part: string }) => `#/network/${share.part}`;
