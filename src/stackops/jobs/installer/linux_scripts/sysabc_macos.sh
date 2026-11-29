
# a line starting with ::step:: opens a step in the group install view
echo "::step::1/4 Homebrew"
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
# Homebrew on Apple Silicon lives outside the default PATH
if [ -x /opt/homebrew/bin/brew ]; then
    eval "$(/opt/homebrew/bin/brew shellenv)"
fi
echo "::step::2/4 update Homebrew"
brew update || true
echo "::step::3/4 GnuPG"
brew install gnupg

# done with Homebrew: the group install lets the next system installer run while bun downloads
echo "::system-ready::"
echo "::step::4/4 bun"
curl -fsSL https://bun.com/install | bash
# installers the group install starts after this one get bun's folder on their PATH
echo "::path::$HOME/.bun/bin"
# brew install openssl ffmpeg make curl nano git
echo "✅ Essential tools installation complete."
