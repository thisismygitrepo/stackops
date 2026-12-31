// A release tag as a version number: "v1.2.3" reads "1.2.3", the way the installed version is written beside it. Other tags stay as they are.
export const versionText = (tag: string) => tag.replace(/^v(?=\d)/, "");
