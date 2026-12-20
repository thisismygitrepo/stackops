from typing import TYPE_CHECKING, Annotated, cast, get_args

import typer
from stackops.utils.cli_utils.interaction import require_interactive
from stackops.scripts.python.helpers.helpers_agents.agents_json import emit_agent_json

from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import (
    BROWSER_TECH_NAMES,
    BROWSER_TECH_NAMES_WITHOUT_AGENT,
    BrowserRuntimeOption,
    BrowserTechName,
    BrowserTechSelection,
    ChromiumBrowserName,
    DEFAULT_BROWSER_PORT,
    CHROMIUM_BROWSER_NAMES,
    DEFAULT_BROWSER_PROFILE_PORT_START,
    PROFILE_BROWSER_NAMES,
    ProfileBrowserName,
)
from stackops.scripts.python.helpers.helpers_agents.agents_skill_types import SKILL_INSTALL_COMMAND_BACKEND
from stackops.utils.default_browser import DEFAULT_BROWSER_HELP, resolve_browser
from stackops.utils.default_multiplexer import DEFAULT_SESSION_MULTIPLEXER_HELP
from stackops.utils.schemas.config.browser_types import BROWSER_NAMES, BrowserName
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS

if TYPE_CHECKING:
    from stackops.utils.network.address import InterfaceIPv4Address

BROWSER_RUNTIME_HELP: str = (
    "Where browser processes run: tmux/t, tuios/u, zellij/z (Zellij 0.45+), or detached/d background processes; "
    "on Windows a detached launch from session 0 (e.g. over SSH) opens on the logged-on user's desktop through a scheduled task. "
    f"{DEFAULT_SESSION_MULTIPLEXER_HELP}"
)


def _default_browser[SupportedBrowser: BrowserName](browser: SupportedBrowser | None, supported: tuple[SupportedBrowser, ...]) -> SupportedBrowser:
    try:
        return resolve_browser(browser=browser, supported=supported)
    except ValueError as error:
        raise typer.BadParameter(str(error), param_hint="--browser") from error


def install_tech(
    tool: Annotated[
        BrowserTechSelection,
        typer.Option(
            "--tool",
            "-w",
            help=("Browser automation tech: agent-browser, browser-use, pinchtab, playwright-cli, chrome-devtools-mcp, playwright-mcp, omp, or all."),
            case_sensitive=False,
            show_choices=True,
        ),
    ] = "agent-browser",
    agent: Annotated[
        AGENTS | None,
        typer.Option(
            "--agent",
            "-a",
            help="Agent to receive the browser skill or MCP configuration guidance; not used by omp. Omit to choose interactively.",
            case_sensitive=False,
            show_choices=True,
        ),
    ] = None,
    backend: Annotated[
        SKILL_INSTALL_COMMAND_BACKEND,
        typer.Option(
            "--backend", "-b", help="Upstream skills CLI runner used by agent-browser and pinchtab.", case_sensitive=False, show_choices=True
        ),
    ] = "npx",
) -> None:
    """Install browser automation CLI, MCP support, or a browser-capable agent."""
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_impl import install_browser_tech

    try:
        selected_technologies: tuple[BrowserTechName, ...] = BROWSER_TECH_NAMES if tool == "all" else (tool,)
        resolved_agent = agent
        if resolved_agent is None and any(technology not in BROWSER_TECH_NAMES_WITHOUT_AGENT for technology in selected_technologies):
            require_interactive("Choosing a browser agent; supply --agent")
            from stackops.utils.default_agent import resolve_agent
            from stackops.utils.options_utils.options import choose_from_options

            default_agent = resolve_agent(agent=None)
            agent_options: list[AGENTS] = [default_agent, *(option for option in cast(tuple[AGENTS, ...], get_args(AGENTS)) if option != default_agent)]
            resolved_agent = choose_from_options(options=agent_options, msg="Choose agent", multi=False, custom_input=False, header="Agent", tv=True)
            if resolved_agent is None:
                raise ValueError("Selection cancelled for agent")
        results = tuple(
            install_browser_tech(which=selected_technology, agent=resolved_agent, backend=backend) for selected_technology in selected_technologies
        )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    for result in results:
        typer.echo(f"Prepared {result.which} in: {result.install_root}")
        for command in result.commands:
            typer.echo(f"Ran: {' '.join(command)}")
        for guide_path in result.guide_paths:
            typer.echo(f"Wrote: {guide_path}")
        if len(result.mcp_servers) > 0:
            typer.echo(f"MCP catalog servers: {', '.join(result.mcp_servers)}")
            typer.echo(f"Install into an agent with: stackops agents add-mcp {','.join(result.mcp_servers)} --agent {resolved_agent} --scope workspace")


def _parse_profile_names(*, raw_profile: str) -> tuple[str, ...]:
    names = tuple(name.strip() for name in raw_profile.split(","))
    if any(name == "" for name in names):
        raise typer.BadParameter("--profile entries cannot be empty")
    if len(set(names)) != len(names):
        raise typer.BadParameter("--profile entries must be unique")
    return names


def launch_browser(
    port: Annotated[
        int, typer.Option("--port", "-p", help="Browser automation endpoint port; with multiple profiles, consecutive ports are used starting here.")
    ] = DEFAULT_BROWSER_PORT,
    browser: Annotated[
        BrowserName | None, typer.Option("--browser", "-b", help=f"Browser to launch for agent automation. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True)
    ] = None,
    profile: Annotated[
        str | None,
        typer.Option(
            "--profile",
            "-r",
            help=(
                "Comma-separated StackOps profiles under ~/data/browsers-profiles/<browser>/<profile>; each profile gets its own endpoint. "
                "Omit for a fresh port-scoped profile."
            ),
        ),
    ] = None,
    tmp: Annotated[bool, typer.Option("--tmp", "-t", help="Copy --profile to <profile>/.tmp/<random-alias> and launch the copy.")] = False,
    lan: Annotated[bool, typer.Option("--lan", "-l", help="Expose endpoints on 0.0.0.0 through a localhost relay.")] = False,
    runtime: Annotated[
        BrowserRuntimeOption | None,
        typer.Option(
            "--runtime",
            "-m",
            help=BROWSER_RUNTIME_HELP,
            case_sensitive=False,
        ),
    ] = None,
    attach: Annotated[bool, typer.Option("--attach", "-a", help="Attach to the launched browser window; not available with --runtime detached.")] = False,
    new_window: Annotated[
        bool,
        typer.Option(
            "--new-window",
            "-w",
            help="Claim a browser window per endpoint (not Safari): a browser that is already running gets a new window; its id and tabs are reported.",
        ),
    ] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print browser endpoint and launch records as JSON.")] = False,
) -> None:
    """Launch browser automation endpoints with isolated profiles when supported."""
    browser = _default_browser(browser=browser, supported=BROWSER_NAMES)
    from rich.console import Console

    from stackops.scripts.python.helpers.helpers_agents.agents_browser_hosts import resolve_browser_runtime
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_launch_models import ExistingBrowserLaunchResult, NewBrowserLaunchResult
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_rich_output import build_browser_launch_summary, build_browser_launches_summary
    from stackops.scripts.python.helpers.helpers_agents.browser_launchers.registry import get_browser_launcher

    try:
        resolved_runtime = resolve_browser_runtime(runtime=runtime)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    if new_window and get_browser_launcher(browser=browser).endpoint_protocol == "webdriver":
        raise typer.BadParameter(f"--new-window is not available for {browser}: its WebDriver endpoint has no browser windows to manage")
    if attach:
        if resolved_runtime == "detached" or json_output:
            raise typer.BadParameter("--attach cannot be combined with --runtime detached or --json")
        require_interactive("Attaching to a browser window")
    profile_names: tuple[str | None, ...] = (None,) if profile is None else _parse_profile_names(raw_profile=profile)
    lan_address: InterfaceIPv4Address | None = None
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_app_window_models import BrowserAppWindow
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_app_windows import claim_browser_window
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_launch import launch_browser as launch_browser_impl

        if lan:
            from stackops.utils.network.address import select_lan_interface_ipv4

            lan_address = select_lan_interface_ipv4(prefer_vpn=False)
            if lan_address is None:
                raise RuntimeError("Could not determine a local LAN IPv4 address for the browser endpoint.")
        results = tuple(
            launch_browser_impl(browser=browser, port=port + offset, profile_name=profile_name, temporary=tmp, lan=lan, runtime=resolved_runtime)
            for offset, profile_name in enumerate(profile_names)
        )
        browser_windows: tuple[BrowserAppWindow | None, ...] = tuple(
            claim_browser_window(browser=result.browser, port=result.browser_port, open_new=isinstance(result, ExistingBrowserLaunchResult))
            if new_window
            else None
            for result in results
        )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_json import browser_launch_receipt

        emit_agent_json(
            [
                browser_launch_receipt(result=result, browser_window=browser_window, lan_address=lan_address)
                for result, browser_window in zip(results, browser_windows, strict=True)
            ]
        )
        return
    console = Console()
    if len(results) == 1:
        console.print(build_browser_launch_summary(result=results[0], lan_address=lan_address))
    else:
        console.print(build_browser_launches_summary(results=results, lan_address=lan_address))
    for result, browser_window in zip(results, browser_windows, strict=True):
        if browser_window is not None:
            tab_ids = ", ".join(tab.tab_id for tab in browser_window.tabs)
            typer.echo(f"Browser window {browser_window.window_id} on port {result.port} · tab {tab_ids}")
    first_windows = next((result.windows for result in results if isinstance(result, NewBrowserLaunchResult) and result.windows is not None), None)
    if attach and first_windows is not None:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_hosts import attach_browser_windows

        try:
            attach_browser_windows(handle=first_windows)
        except RuntimeError as error:
            typer.echo(f"Browser endpoint is running, but attachment failed: {error}", err=True)
            raise typer.Exit(code=1) from error


def close_browser(
    port: Annotated[
        int | None,
        typer.Option("--port", "-p", help="Port of the tracked browser automation endpoint to close. Defaults to 9331 when --profile is omitted."),
    ] = None,
    browser: Annotated[
        BrowserName | None, typer.Option("--browser", "-b", help=f"Browser whose tracked launch should be closed. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True)
    ] = None,
    profile: Annotated[
        str | None,
        typer.Option(
            "--profile",
            "-r",
            help="Comma-separated saved StackOps profiles under ~/data/browsers-profiles/<browser>/<profile> whose tracked launches should be closed.",
        ),
    ] = None,
    window: Annotated[
        str | None,
        typer.Option(
            "--window", "-w", help="Close only this browser window id (see status) on the --port endpoint; the browser and its other windows keep running."
        ),
    ] = None,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print closed launch identities as JSON.")] = False,
) -> None:
    """Close one tracked browser endpoint by --port, its saved profiles by --profile, or one browser window by --window."""
    browser = _default_browser(browser=browser, supported=BROWSER_NAMES)
    if window is not None:
        if profile is not None:
            raise typer.BadParameter("--window closes one window on the --port endpoint; it cannot be combined with --profile")
        window_port = DEFAULT_BROWSER_PORT if port is None else port
        try:
            from stackops.scripts.python.helpers.helpers_agents.agents_browser_app_windows import close_browser_window

            closed_window = close_browser_window(browser=browser, port=window_port, window_id=window)
        except ValueError as error:
            raise typer.BadParameter(str(error)) from error
        except RuntimeError as error:
            typer.echo(str(error), err=True)
            raise typer.Exit(code=1) from error
        if json_output:
            emit_agent_json(closed_window)
            return
        typer.echo(f"Closed {browser} window {closed_window.window_id} ({len(closed_window.tabs)} tab(s)) on port {window_port}; the browser keeps running.")
        return
    profile_names: tuple[str, ...] | None = None
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_close import (
            close_browser_launch,
            close_named_browser_profile_launches,
            describe_closed_runtimes,
        )

        if profile is not None:
            if port is not None:
                raise ValueError("Choose either --port or --profile, not both")
            profile_names = _parse_profile_names(raw_profile=profile)
            match browser:
                case "chrome" | "brave" | "edge" | "firefox":
                    result = close_named_browser_profile_launches(browser=browser, profile_names=profile_names)
                case "safari":
                    raise ValueError("Safari does not support saved profiles; close it with --port")
        else:
            result = close_browser_launch(browser=browser, port=DEFAULT_BROWSER_PORT if port is None else port)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        emit_agent_json(result)
        return
    if profile_names is not None:
        profile_label = ", ".join(profile_names)
        if not result.closed:
            typer.echo(f"No active {browser} saved-profile launches found for: {profile_label}.")
            return
        typer.echo(
            f"Closed {len(result.closed)} {browser} saved-profile launch(es) for {profile_label} ({describe_closed_runtimes(result=result)})."
        )
        return
    resolved_port = DEFAULT_BROWSER_PORT if port is None else port
    if not result.closed:
        typer.echo(f"No active {browser} launch found on port {resolved_port}.")
        return
    typer.echo(f"Closed {browser} launch on port {resolved_port} ({describe_closed_runtimes(result=result)}).")


def batch_launch(
    browser: Annotated[
        ProfileBrowserName | None,
        typer.Option("--browser", "-b", help=f"Browser whose saved profiles should all be launched. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True),
    ] = None,
    port_start: Annotated[
        int, typer.Option("--port-start", "--port", "-p", help="Base port for profile endpoints; p1 uses this value plus 1.")
    ] = DEFAULT_BROWSER_PROFILE_PORT_START,
    max_profiles: Annotated[
        int | None, typer.Option("--max-profiles", "--max", "-n", min=1, help="Maximum profiles to launch; fewer are used when fewer are available.")
    ] = None,
    lan: Annotated[bool, typer.Option("--lan", "-l", help="Expose endpoints on 0.0.0.0 through localhost relays.")] = False,
    runtime: Annotated[
        BrowserRuntimeOption | None,
        typer.Option(
            "--runtime",
            "-m",
            help=BROWSER_RUNTIME_HELP,
            case_sensitive=False,
        ),
    ] = None,
    attach: Annotated[
        bool, typer.Option("--attach", "-a", help="Attach to the first launched browser window; not available with --runtime detached.")
    ] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print browser endpoint and launch records as JSON.")] = False,
) -> None:
    """Launch every saved profile for one browser on its assigned port."""
    browser = _default_browser(browser=browser, supported=PROFILE_BROWSER_NAMES)
    from rich.console import Console

    from stackops.scripts.python.helpers.helpers_agents.agents_browser_hosts import resolve_browser_runtime
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_launch_models import NewBrowserLaunchResult
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_rich_output import build_browser_launches_summary

    try:
        resolved_runtime = resolve_browser_runtime(runtime=runtime)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    if attach:
        if resolved_runtime == "detached" or json_output:
            raise typer.BadParameter("--attach cannot be combined with --runtime detached or --json")
        require_interactive("Attaching to a browser window")
    lan_address: InterfaceIPv4Address | None = None
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_batch import build_browser_profile_launch_specs
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_launch import launch_browser as launch_browser_impl

        specs = build_browser_profile_launch_specs(browser=browser, port_start=port_start)
        if max_profiles is not None:
            specs = specs[:max_profiles]
        if lan:
            from stackops.utils.network.address import select_lan_interface_ipv4

            lan_address = select_lan_interface_ipv4(prefer_vpn=False)
            if lan_address is None:
                raise RuntimeError("Could not determine a local LAN IPv4 address for the browser endpoints.")
        results = tuple(
            launch_browser_impl(browser=spec.browser, port=spec.port, profile_name=spec.profile_name, temporary=False, lan=lan, runtime=resolved_runtime)
            for spec in specs
        )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_json import browser_launch_receipt

        emit_agent_json([browser_launch_receipt(result=result, browser_window=None, lan_address=lan_address) for result in results])
        return
    Console().print(build_browser_launches_summary(results=results, lan_address=lan_address))
    first_windows = next((result.windows for result in results if isinstance(result, NewBrowserLaunchResult) and result.windows is not None), None)
    if attach and first_windows is not None:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_hosts import attach_browser_windows

        try:
            attach_browser_windows(handle=first_windows)
        except RuntimeError as error:
            typer.echo(f"Browser endpoints are running, but attachment failed: {error}", err=True)
            raise typer.Exit(code=1) from error


def batch_close(
    browser: Annotated[
        ProfileBrowserName | None,
        typer.Option(
            "--browser", "-b", help=f"Browser whose StackOps-tracked saved-profile launches should be closed. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True
        ),
    ] = None,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print closed launch identities as JSON.")] = False,
) -> None:
    """Close tracked saved-profile launches for one browser."""
    browser = _default_browser(browser=browser, supported=PROFILE_BROWSER_NAMES)
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_close import close_all_browser_profile_launches, describe_closed_runtimes

        result = close_all_browser_profile_launches(browser=browser)
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        emit_agent_json(result)
        return
    browser_label = browser.title()
    if not result.closed:
        typer.echo(f"No active {browser_label} saved-profile launches found.")
        return
    typer.echo(f"Closed {len(result.closed)} {browser_label} saved-profile launch(es) ({describe_closed_runtimes(result=result)}).")


def status(
    all_browsers: Annotated[
        bool, typer.Option("--all", "-a", help="Show every open browser, whether StackOps launched it or not, instead of tracked launches.")
    ] = False,
    browser: Annotated[
        BrowserName | None,
        typer.Option("--browser", "-b", help="Only show this browser. Omit to show all browsers.", case_sensitive=False, show_choices=True),
    ] = None,
    tabs: Annotated[
        bool,
        typer.Option(
            "--tabs",
            "-t",
            help=(
                "Also list the title and URL of every open tab. With --all on macOS, Chromium browsers without a debug port are read "
                "through Apple events, which macOS asks to allow once."
            ),
        ),
    ] = False,
    focus: Annotated[
        bool,
        typer.Option("--focus", "-f", help="Pick one open tab interactively, then bring its browser window to the front with that tab selected."),
    ] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print collected browser status records as JSON.")] = False,
) -> None:
    """Show StackOps browser launches across tmux, tuios, zellij and detached runtimes."""
    if focus and json_output:
        raise typer.BadParameter("--focus picks a tab interactively and cannot be combined with --json.")
    if focus:
        require_interactive("Choosing a browser tab to focus")
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_app_window_models import BrowserWindowsUnavailable
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_status import (
            collect_browser_launch_windows_status,
            collect_open_browser_status,
            show_browser_launch_status,
            show_open_browser_status,
        )
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_tabs import (
            choose_browser_tab,
            collect_launch_tabs,
            collect_open_browser_tabs,
            show_browser_tabs,
        )

        if all_browsers:
            rows = collect_open_browser_status(browser=browser, without_endpoint=tabs or focus)
            browser_tabs = collect_open_browser_tabs(rows=rows)
            unreadable_browser_count = sum(1 for row in rows if isinstance(row.browser_windows, BrowserWindowsUnavailable))
            if json_output:
                emit_agent_json(rows)
            elif not focus:
                show_open_browser_status(rows=rows)
        else:
            statuses = collect_browser_launch_windows_status(browser=browser)
            browser_tabs = collect_launch_tabs(statuses=statuses)
            unreadable_browser_count = sum(1 for launch_status in statuses if isinstance(launch_status.browser_windows, BrowserWindowsUnavailable))
            if json_output:
                emit_agent_json(statuses)
            elif not focus:
                show_browser_launch_status(statuses=statuses)
        if focus:
            if not browser_tabs:
                raise RuntimeError(
                    f"No tabs to focus: none of the {unreadable_browser_count} open browser(s) has readable tabs."
                    if all_browsers
                    else "No tabs to focus in StackOps browser launches. Add --all to include browsers StackOps did not launch."
                )
            selected = choose_browser_tab(tabs=browser_tabs)
            if selected is None:
                raise typer.Exit(code=1)
            from stackops.scripts.python.helpers.helpers_agents.agents_browser_app_windows import focus_browser_tab

            focus_browser_tab(
                browser=selected.browser,
                process_id=selected.process_id,
                port=selected.port,
                window_id=selected.window.window_id,
                tab_id=selected.tab.tab_id,
            )
            typer.echo(f"Focused {selected.browser} (PID {selected.process_id}): {selected.tab.title or selected.tab.url}")
        elif tabs and not json_output:
            show_browser_tabs(tabs=browser_tabs, unreadable_browser_count=unreadable_browser_count)
    except FileNotFoundError as error:
        typer.echo("Choosing a tab interactively requires Television (tv) on PATH.", err=True)
        raise typer.Exit(code=1) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error


def list_profiles(
    sites: Annotated[
        list[str] | None,
        typer.Argument(
            help=(
                "Sites to check in every profile, e.g. google slack oracle. Each is matched as a case-insensitive part of the cookie host "
                "and reports the sign-in state, accounts, saved logins and last activity."
            )
        ),
    ] = None,
    browser: Annotated[
        ChromiumBrowserName | None,
        typer.Option("--browser", "-b", help=f"Chromium-family browser whose profiles should be listed. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True),
    ] = None,
    native: Annotated[
        bool,
        typer.Option("--native", "-n", help="List the browser's own profiles from its normal location instead of saved StackOps profiles."),
    ] = False,
    json_output: Annotated[bool, typer.Option("--json", "-j", help="Print the profile rows as JSON.")] = False,
) -> None:
    """List a browser's profiles with their state, browser account and what each is signed in to.

    Reads profile files only: cookie hosts, names and expiry, saved-login usernames and the browser's own account. Cookie values and
    passwords are never read or decrypted, so account names are known for Google (recorded by the browser) and for saved logins.
    """
    browser = _default_browser(browser=browser, supported=CHROMIUM_BROWSER_NAMES)
    from datetime import UTC, datetime

    resolved_sites = tuple(site.strip() for site in sites or ())
    if any(site == "" for site in resolved_sites):
        raise typer.BadParameter("Sites cannot be empty")
    if len(set(resolved_sites)) != len(resolved_sites):
        raise typer.BadParameter("Sites must be unique")
    now = datetime.now(tz=UTC)
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_profile_inventory import collect_browser_profile_inventory

        rows = collect_browser_profile_inventory(browser=browser, native=native, sites=resolved_sites, now=now)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    if json_output:
        emit_agent_json(rows)
        return
    from rich.console import Console

    from stackops.scripts.python.helpers.helpers_agents.agents_browser_profile_inventory_output import build_browser_profile_inventory_table

    Console().print(build_browser_profile_inventory_table(browser=browser, native=native, sites=resolved_sites, rows=rows, now=now))


def declutter(
    profile: Annotated[
        str | None,
        typer.Option(
            "--profile",
            "-r",
            help="Comma-separated StackOps profiles under ~/data/browsers-profiles/<browser>/<profile>. Omit with --all.",
        ),
    ] = None,
    browser: Annotated[
        ProfileBrowserName | None,
        typer.Option("--browser", "-b", help=f"Browser whose profile should be decluttered. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True),
    ] = None,
    all_profiles: Annotated[
        bool, typer.Option("--all", "-a", help="Declutter every saved profile for the browser instead of --profile.")
    ] = False,
    deep: Annotated[
        bool,
        typer.Option(
            "--deep",
            "-D",
            help="Also remove site CacheStorage caches (offline PWA caches; preserves cookies, logins, LocalStorage, and IndexedDB).",
        ),
    ] = False,
    dry_run: Annotated[
        bool, typer.Option("--dry-run", "-d", help="Scan and report what would be removed without deleting anything.")
    ] = False,
) -> None:
    """Remove rebuildable models, caches, crash dumps, and closed .tmp copies from closed browser profiles."""
    browser = _default_browser(browser=browser, supported=PROFILE_BROWSER_NAMES)
    if profile is not None and all_profiles:
        raise typer.BadParameter("Choose either --profile or --all, not both")
    if not all_profiles and profile is None:
        raise typer.BadParameter("Provide --profile or --all")
    profile_names: tuple[str, ...] | None = None if profile is None else _parse_profile_names(raw_profile=profile)
    from rich.console import Console

    from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter import (
        declutter_all_browser_profiles,
        declutter_browser_profiles,
    )
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_models import (
        BrowserProfileDeclutterResult,
        DeclutterProgressCallback,
    )
    from stackops.scripts.python.helpers.helpers_agents.agents_browser_declutter_output import (
        build_browser_declutter_summary,
        run_declutter_with_progress,
    )

    console = Console()

    def run_declutter(on_progress: DeclutterProgressCallback) -> tuple[BrowserProfileDeclutterResult, ...]:
        if profile_names is not None:
            return declutter_browser_profiles(browser=browser, profile_names=profile_names, dry_run=dry_run, deep=deep, on_progress=on_progress)
        return declutter_all_browser_profiles(browser=browser, dry_run=dry_run, deep=deep, on_progress=on_progress)

    try:
        results = run_declutter_with_progress(console=console, run_declutter=run_declutter, dry_run=dry_run)
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    console.print(build_browser_declutter_summary(browser=browser, results=results, dry_run=dry_run, deep=deep))


def replicate(
    count: Annotated[int, typer.Option("--count", "-c", min=1, help="Number of copies to create as p1, p2, ... pN when --target is omitted.")] = 1,
    target: Annotated[
        str | None, typer.Option("--target", "-t", help="Destination profile name or comma-separated names, e.g. work,personal. Copy count is inferred.")
    ] = None,
    browser: Annotated[
        ProfileBrowserName | None,
        typer.Option("--browser", "-b", help=f"Browser whose profile should be replicated. {DEFAULT_BROWSER_HELP}", case_sensitive=False, show_choices=True),
    ] = None,
    profile: Annotated[
        str | None,
        typer.Option(
            "--profile",
            "-r",
            help="Source StackOps profile (default: base). With --native, use a browser profile name or folder; omit to choose from a table.",
        ),
    ] = None,
    native: Annotated[
        bool, typer.Option("--native", "-n", help="Copy a profile from the browser's normal location. Quit the browser before copying.")
    ] = False,
    overwrite: Annotated[
        bool, typer.Option("--overwrite", "-o", help="Delete existing destination profiles completely before copying the source profile.")
    ] = False,
) -> None:
    """Copy a closed StackOps or native browser profile to named destinations."""
    browser = _default_browser(browser=browser, supported=PROFILE_BROWSER_NAMES)
    try:
        from stackops.scripts.python.helpers.helpers_agents.agents_browser_profiles import replicate_browser_profile

        if target is None:
            target_names = tuple(f"""p{index}""" for index in range(1, count + 1))
        else:
            if count != 1:
                raise typer.BadParameter("Use either --target or --count; --target sets the number of copies")
            target_names = tuple(name.strip() for name in target.split(","))
            if any(name == "" for name in target_names):
                raise typer.BadParameter("--target entries cannot be empty")
            if len(set(target_names)) != len(target_names):
                raise typer.BadParameter("--target entries must be unique")

        if native:
            from stackops.scripts.python.helpers.helpers_agents.agents_browser_native_replication import replicate_native_browser_profile
            from stackops.scripts.python.helpers.helpers_agents.agents_browser_native_selection import select_native_browser_profile

            selected_profile = select_native_browser_profile(browser=browser, profile_name=profile)
            typer.echo(f"Native source: {selected_profile.name} ({selected_profile.profile_path})")
            result = replicate_native_browser_profile(browser=browser, profile=selected_profile, target_names=target_names, overwrite=overwrite)
        else:
            result = replicate_browser_profile(
                browser=browser, profile_name="base" if profile is None else profile, target_names=target_names, overwrite=overwrite
            )
    except ValueError as error:
        raise typer.BadParameter(str(error)) from error
    except RuntimeError as error:
        typer.echo(str(error), err=True)
        raise typer.Exit(code=1) from error

    typer.echo(f"Replicated {browser} profile: {result.source_path}")
    for destination_path in result.destination_paths:
        typer.echo(f"Created: {destination_path}")
    typer.echo(f"Source size: {_format_mebibytes(byte_count=result.source_size_bytes)} MiB")


def _format_mebibytes(*, byte_count: int) -> str:
    return f"{byte_count / (1024 * 1024):,.1f}"


def get_app() -> typer.Typer:
    browser_app = typer.Typer(
        help="🌐 <b> Browser automation for agent CLIs and MCP", no_args_is_help=True, add_help_option=True, add_completion=False,
        context_settings={"help_option_names": ["-h", "--help"]},
    )
    browser_app.command(name="install", no_args_is_help=False, short_help="📦 <i> Install browser tools or prepare MCP setup guides")(
        install_tech
    )
    browser_app.command(name="i", no_args_is_help=False, hidden=True)(install_tech)
    browser_app.command(name="launch", no_args_is_help=False, short_help="🚀 <l> Launch browser automation endpoint")(launch_browser)
    browser_app.command(name="l", no_args_is_help=False, hidden=True)(launch_browser)
    browser_app.command(name="close", no_args_is_help=False, short_help="❌ <c> Close tracked endpoints by port or profile names")(close_browser)
    browser_app.command(name="c", no_args_is_help=False, hidden=True)(close_browser)
    browser_app.command(name="batch-launch", no_args_is_help=False, short_help="🚀 <L> Launch every saved profile for one browser")(batch_launch)
    browser_app.command(name="L", no_args_is_help=False, hidden=True)(batch_launch)
    browser_app.command(name="batch-close", no_args_is_help=False, short_help="❌ <C> Close tracked saved-profile browser launches")(batch_close)
    browser_app.command(name="C", no_args_is_help=False, hidden=True)(batch_close)
    browser_app.command(name="status", no_args_is_help=False, short_help="📊 <s> Show active browser launches")(status)
    browser_app.command(name="s", no_args_is_help=False, hidden=True)(status)
    browser_app.command(name="profiles", no_args_is_help=False, short_help="🪪 <p> List profiles and what each is signed in to")(list_profiles)
    browser_app.command(name="p", no_args_is_help=False, hidden=True)(list_profiles)
    browser_app.command(name="declutter", no_args_is_help=False, short_help="🧹 <d> Remove rebuildable browser profile data")(declutter)
    browser_app.command(name="d", no_args_is_help=False, hidden=True)(declutter)
    browser_app.command(name="replicate", no_args_is_help=True, short_help="🧬 <r> Copy a StackOps or native profile to named destinations")(replicate)
    browser_app.command(name="r", no_args_is_help=True, hidden=True)(replicate)
    return browser_app
