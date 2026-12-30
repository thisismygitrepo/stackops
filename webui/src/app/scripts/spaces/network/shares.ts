export const SHARES = {
  folder: { path: "devops network share-server", part: "share-folder", emoji: "🌐", title: "Share a folder", blurb: "Put a file or a folder on a web page others can open, download from and upload to." },
  terminal: { path: "devops network share-terminal", part: "share-terminal", emoji: "📡", title: "Share this terminal", blurb: "Open a terminal on this machine in someone's browser, or a session you already have running." },
  send: { path: "devops network send", part: "send", emoji: "📤", title: "Send files", blurb: "Hand a file, a folder or some text straight to another machine with a code, or to your agent with a QR code.", explainer: "send-propose" as const },
  receive: { path: "devops network receive", part: "receive", emoji: "📥", title: "Receive files", blurb: "Take what another machine sends: type its code, or make the code here.", explainer: "receive-propose" as const },
  link: { path: "devops network share-temp-file", part: "temp-link", emoji: "⏳", title: "Share a temporary link", blurb: "Upload one file and get a link that works for a few days." },
  workspace: { path: "devops network vscode-share", part: "workspace", emoji: "💻", title: "Share this workspace", blurb: "Open a folder of this machine in VS Code, in a browser or from anywhere." },
};
export const hashOf = (share: { part: string }) => `#/network/${share.part}`;
