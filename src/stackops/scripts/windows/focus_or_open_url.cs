using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Automation;
using Microsoft.Win32;

namespace StackOps {
    internal static class FocusOrOpenUrl {
        [StructLayout(LayoutKind.Sequential)]
        private struct POINT {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WINDOWPLACEMENT {
            public uint length;
            public uint flags;
            public uint showCmd;
            public POINT ptMinPosition;
            public POINT ptMaxPosition;
            public RECT rcNormalPosition;
        }

        private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowPlacement(IntPtr hWnd, ref WINDOWPLACEMENT lpwndpl);

        [DllImport("user32.dll")]
        private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("kernel32.dll")]
        private static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("user32.dll")]
        private static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool AllowSetForegroundWindow(int dwProcessId);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        private static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        private static extern bool SetCursorPos(int x, int y);

        [DllImport("user32.dll")]
        private static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        private const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        private const uint MOUSEEVENTF_LEFTUP = 0x0004;

        private sealed class WindowInfo {
            public IntPtr Handle;
            public string Title;
        }

        private sealed class BrowserInfo {
            public string ProcessName;
            public string ExePath;
        }

        [STAThread]
        private static int Main(string[] args) {
            try {
                if (!SetProcessDpiAwarenessContext(new IntPtr(-4))) {
                    SetProcessDPIAware();
                }
            } catch {
                try {
                    SetProcessDPIAware();
                } catch {
                    // Older Windows fallback.
                }
            }

            string browser = "brave";
            string url = "";
            string titlePattern = "";
            string clickButton = "";
            string focusEdit = "";

            for (int i = 0; i < args.Length; i++) {
                string arg = args[i];
                if ((arg == "--browser" || arg == "-b") && i + 1 < args.Length) {
                    browser = args[++i].ToLowerInvariant();
                } else if ((arg == "--url" || arg == "-u") && i + 1 < args.Length) {
                    url = args[++i];
                } else if ((arg == "--title" || arg == "-t") && i + 1 < args.Length) {
                    titlePattern = args[++i];
                } else if ((arg == "--click-button" || arg == "-c") && i + 1 < args.Length) {
                    clickButton = args[++i];
                } else if ((arg == "--focus-edit" || arg == "-f") && i + 1 < args.Length) {
                    focusEdit = args[++i];
                }
            }

            if (string.IsNullOrWhiteSpace(url)) {
                return 2;
            }

            BrowserInfo browserInfo = ResolveBrowser(browser);
            if (browserInfo == null) {
                return 3;
            }

            string pattern = titlePattern;
            if (string.IsNullOrWhiteSpace(pattern)) {
                Uri parsed;
                pattern = Uri.TryCreate(url, UriKind.Absolute, out parsed)
                    ? Regex.Escape(parsed.Host)
                    : Regex.Escape(url);
            }
            Regex titleRegex = new Regex(pattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

            List<WindowInfo> windows = FindBrowserWindows(browserInfo.ProcessName);
            IntPtr targetWindow = IntPtr.Zero;
            int clickWaitMs = 1200;

            foreach (WindowInfo win in windows) {
                if (titleRegex.IsMatch(win.Title)) {
                    FocusWindow(win.Handle);
                    targetWindow = win.Handle;
                    break;
                }
            }

            if (targetWindow == IntPtr.Zero) {
                foreach (WindowInfo win in windows) {
                    if (TrySelectMatchingTab(win.Handle, titleRegex)) {
                        targetWindow = win.Handle;
                        break;
                    }
                }
            }

            if (targetWindow == IntPtr.Zero) {
                clickWaitMs = 8000;
                ProcessStartInfo startInfo = new ProcessStartInfo {
                    FileName = browserInfo.ExePath,
                    Arguments = "\"" + url.Replace("\"", "") + "\"",
                    UseShellExecute = false
                };
                Process.Start(startInfo);

                Stopwatch sw = Stopwatch.StartNew();
                while (sw.ElapsedMilliseconds < 3000) {
                    Thread.Sleep(100);
                    List<WindowInfo> afterWindows = FindBrowserWindows(browserInfo.ProcessName);
                    foreach (WindowInfo win in afterWindows) {
                        if (titleRegex.IsMatch(win.Title)) {
                            FocusWindow(win.Handle);
                            targetWindow = win.Handle;
                            break;
                        }
                    }
                    if (targetWindow != IntPtr.Zero) {
                        break;
                    }
                    if (afterWindows.Count > 0 && windows.Count == 0) {
                        FocusWindow(afterWindows[0].Handle);
                        targetWindow = afterWindows[0].Handle;
                        break;
                    }
                }

                if (targetWindow == IntPtr.Zero) {
                    List<WindowInfo> fallback = FindBrowserWindows(browserInfo.ProcessName);
                    if (fallback.Count > 0) {
                        FocusWindow(fallback[0].Handle);
                        targetWindow = fallback[0].Handle;
                    }
                }
            }

            if (targetWindow != IntPtr.Zero && !string.IsNullOrWhiteSpace(clickButton)) {
                TryClickButton(targetWindow, clickButton, clickWaitMs);
                if (!string.IsNullOrWhiteSpace(focusEdit)) {
                    Thread.Sleep(120);
                }
            }
            if (targetWindow != IntPtr.Zero && !string.IsNullOrWhiteSpace(focusEdit)) {
                TryFocusEdit(targetWindow, focusEdit, clickWaitMs);
            }
            return 0;
        }

        private static BrowserInfo ResolveBrowser(string browser) {
            string processName;
            string appPathKey;
            string[] candidates;
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);

            switch (browser) {
                case "brave":
                    processName = "brave";
                    appPathKey = "brave.exe";
                    candidates = new[] {
                        Path.Combine(localAppData, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                        Path.Combine(programFiles, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                        Path.Combine(programFilesX86, @"BraveSoftware\Brave-Browser\Application\brave.exe")
                    };
                    break;
                case "chrome":
                    processName = "chrome";
                    appPathKey = "chrome.exe";
                    candidates = new[] {
                        Path.Combine(programFiles, @"Google\Chrome\Application\chrome.exe"),
                        Path.Combine(programFilesX86, @"Google\Chrome\Application\chrome.exe"),
                        Path.Combine(localAppData, @"Google\Chrome\Application\chrome.exe")
                    };
                    break;
                case "edge":
                    processName = "msedge";
                    appPathKey = "msedge.exe";
                    candidates = new[] {
                        Path.Combine(programFilesX86, @"Microsoft\Edge\Application\msedge.exe"),
                        Path.Combine(programFiles, @"Microsoft\Edge\Application\msedge.exe")
                    };
                    break;
                default:
                    return null;
            }

            foreach (string candidate in candidates) {
                if (!string.IsNullOrEmpty(candidate) && File.Exists(candidate)) {
                    return new BrowserInfo { ProcessName = processName, ExePath = candidate };
                }
            }

            foreach (RegistryKey hive in new[] { Registry.CurrentUser, Registry.LocalMachine }) {
                using (RegistryKey key = hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + appPathKey)) {
                    if (key == null) continue;
                    string regPath = key.GetValue(null) as string;
                    if (!string.IsNullOrEmpty(regPath) && File.Exists(regPath)) {
                        return new BrowserInfo { ProcessName = processName, ExePath = regPath };
                    }
                }
            }
            return null;
        }

        private static List<WindowInfo> FindBrowserWindows(string processName) {
            Process[] procs = Process.GetProcessesByName(processName);
            HashSet<uint> pids = new HashSet<uint>();
            foreach (Process p in procs) {
                pids.Add((uint)p.Id);
                p.Dispose();
            }

            List<WindowInfo> result = new List<WindowInfo>();
            if (pids.Count == 0) {
                return result;
            }

            EnumWindows((hWnd, lParam) => {
                if (!IsWindowVisible(hWnd)) return true;
                uint pid;
                GetWindowThreadProcessId(hWnd, out pid);
                if (!pids.Contains(pid)) return true;
                int length = GetWindowTextLength(hWnd);
                if (length <= 0) return true;
                StringBuilder sb = new StringBuilder(length + 1);
                GetWindowText(hWnd, sb, sb.Capacity);
                string title = sb.ToString();
                if (string.IsNullOrWhiteSpace(title)) return true;
                result.Add(new WindowInfo { Handle = hWnd, Title = title });
                return true;
            }, IntPtr.Zero);

            return result;
        }

        private static AutomationElement FindTabStripShallow(AutomationElement root) {
            TreeWalker walker = TreeWalker.ControlViewWalker;
            Queue<KeyValuePair<AutomationElement, int>> queue = new Queue<KeyValuePair<AutomationElement, int>>();
            queue.Enqueue(new KeyValuePair<AutomationElement, int>(root, 0));

            while (queue.Count > 0) {
                KeyValuePair<AutomationElement, int> item = queue.Dequeue();
                AutomationElement el = item.Key;
                int depth = item.Value;
                if (depth > 8) continue;

                AutomationElement child;
                try {
                    child = walker.GetFirstChild(el);
                } catch {
                    continue;
                }

                while (child != null) {
                    ControlType ct = null;
                    try {
                        ct = child.Current.ControlType;
                    } catch {
                        ct = null;
                    }

                    if (ct == ControlType.Tab) {
                        return child;
                    }
                    if (ct != null && ct != ControlType.Document && ct != ControlType.ToolBar && depth < 8) {
                        queue.Enqueue(new KeyValuePair<AutomationElement, int>(child, depth + 1));
                    }

                    try {
                        child = walker.GetNextSibling(child);
                    } catch {
                        break;
                    }
                }
            }
            return null;
        }

        private static bool TrySelectMatchingTab(IntPtr windowHandle, Regex titleRegex) {
            AutomationElement root;
            try {
                root = AutomationElement.FromHandle(windowHandle);
            } catch {
                return false;
            }
            if (root == null) return false;

            AutomationElement tabStrip = FindTabStripShallow(root);
            if (tabStrip == null) return false;

            CacheRequest cache = new CacheRequest();
            cache.Add(AutomationElement.NameProperty);
            cache.Add(SelectionItemPattern.Pattern);
            cache.Add(InvokePattern.Pattern);
            cache.TreeScope = TreeScope.Element;

            AutomationElementCollection tabs;
            using (cache.Activate()) {
                tabs = tabStrip.FindAll(
                    TreeScope.Descendants,
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.TabItem)
                );
            }

            foreach (AutomationElement tab in tabs) {
                string name;
                try {
                    name = tab.Cached.Name;
                } catch {
                    continue;
                }
                if (string.IsNullOrEmpty(name) || !titleRegex.IsMatch(name)) {
                    continue;
                }

                FocusWindow(windowHandle);
                bool activated = false;
                object patternObj;
                if (tab.TryGetCachedPattern(SelectionItemPattern.Pattern, out patternObj)) {
                    ((SelectionItemPattern)patternObj).Select();
                    activated = true;
                } else if (tab.TryGetCurrentPattern(SelectionItemPattern.Pattern, out patternObj)) {
                    ((SelectionItemPattern)patternObj).Select();
                    activated = true;
                }
                if (!activated) {
                    if (tab.TryGetCachedPattern(InvokePattern.Pattern, out patternObj)) {
                        ((InvokePattern)patternObj).Invoke();
                    } else if (tab.TryGetCurrentPattern(InvokePattern.Pattern, out patternObj)) {
                        ((InvokePattern)patternObj).Invoke();
                    }
                }
                FocusWindow(windowHandle);
                return true;
            }
            return false;
        }

        private static bool TryClickButton(IntPtr windowHandle, string buttonName, int maxWaitMs) {
            Condition exactButtonCondition = new AndCondition(
                new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button),
                new PropertyCondition(AutomationElement.NameProperty, buttonName)
            );

            Stopwatch sw = Stopwatch.StartNew();
            while (true) {
                try {
                    AutomationElement root = AutomationElement.FromHandle(windowHandle);
                    if (root != null) {
                        AutomationElement button = root.FindFirst(TreeScope.Descendants, exactButtonCondition);
                        if (button != null) {
                            object patternObj;
                            if (button.TryGetCurrentPattern(InvokePattern.Pattern, out patternObj)) {
                                ((InvokePattern)patternObj).Invoke();
                                FocusWindow(windowHandle);
                                return true;
                            }
                        }
                    }
                } catch {
                    // Element tree may be mid-render right after switching or opening a tab.
                }

                if (sw.ElapsedMilliseconds >= maxWaitMs) {
                    return false;
                }
                Thread.Sleep(80);
            }
        }

        private static bool TryFocusEdit(IntPtr windowHandle, string editPattern, int maxWaitMs) {
            Regex editRegex = new Regex(editPattern, RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
            PropertyCondition editCondition = new PropertyCondition(
                AutomationElement.ControlTypeProperty,
                ControlType.Edit
            );

            Stopwatch sw = Stopwatch.StartNew();
            while (true) {
                try {
                    AutomationElement root = AutomationElement.FromHandle(windowHandle);
                    if (root != null) {
                        AutomationElementCollection edits = root.FindAll(TreeScope.Descendants, editCondition);
                        foreach (AutomationElement edit in edits) {
                            string name = "";
                            string className = "";
                            try {
                                name = edit.Current.Name ?? "";
                                className = edit.Current.ClassName ?? "";
                            } catch {
                                continue;
                            }
                            if (!editRegex.IsMatch(name) && !editRegex.IsMatch(className)) {
                                continue;
                            }

                            FocusWindow(windowHandle);
                            try {
                                edit.SetFocus();
                            } catch {
                                // Fall through to physical click below.
                            }

                            System.Windows.Rect rect = System.Windows.Rect.Empty;
                            try {
                                rect = edit.Current.BoundingRectangle;
                            } catch {
                                rect = System.Windows.Rect.Empty;
                            }
                            if (!rect.IsEmpty && rect.Width > 8 && rect.Height > 8) {
                                int clickX = (int)(rect.Left + Math.Min(40.0, rect.Width / 2.0));
                                int clickY = (int)(rect.Top + Math.Min(20.0, rect.Height / 2.0));
                                POINT savedCursor;
                                bool hasCursor = GetCursorPos(out savedCursor);
                                SetCursorPos(clickX, clickY);
                                mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
                                mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
                                if (hasCursor) {
                                    SetCursorPos(savedCursor.X, savedCursor.Y);
                                }
                            }
                            return true;
                        }
                    }
                } catch {
                    // Element tree may be mid-render right after switching threads.
                }

                if (sw.ElapsedMilliseconds >= maxWaitMs) {
                    return false;
                }
                Thread.Sleep(80);
            }
        }

        private static void FocusWindow(IntPtr hWnd) {
            if (IsIconic(hWnd)) {
                WINDOWPLACEMENT placement = new WINDOWPLACEMENT();
                placement.length = (uint)Marshal.SizeOf(typeof(WINDOWPLACEMENT));
                GetWindowPlacement(hWnd, ref placement);
                int showCmd = ((placement.flags & 0x0002) != 0) ? 3 : 9;
                ShowWindow(hWnd, showCmd);
            }

            AllowSetForegroundWindow(-1);
            IntPtr fg = GetForegroundWindow();
            uint curThread = GetCurrentThreadId();
            uint fgPid;
            uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out fgPid) : 0;
            uint targetPid;
            uint targetThread = GetWindowThreadProcessId(hWnd, out targetPid);

            bool attachedFg = false;
            bool attachedTarget = false;
            try {
                if (fgThread != 0 && fgThread != curThread) {
                    attachedFg = AttachThreadInput(curThread, fgThread, true);
                }
                if (targetThread != 0 && targetThread != curThread) {
                    attachedTarget = AttachThreadInput(curThread, targetThread, true);
                }
                BringWindowToTop(hWnd);
                SetForegroundWindow(hWnd);
            } finally {
                if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
                if (attachedFg) AttachThreadInput(curThread, fgThread, false);
            }
        }
    }
}
