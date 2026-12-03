# Remote Execution and Networking

The remote layer packages a callable or script into job artifacts, writes the shell and Python wrappers needed to execute it elsewhere, transfers those artifacts, launches the job, and syncs status and results back to the local machine.

It also includes lower-level SSH and networking helpers that are reused outside the job runner.

---

## Remote workflow in one view

```mermaid
graph LR
    A[RemoteStackOpsConfig] --> B[RemoteMachine]
    B --> C[JobParams]
    B --> D[FileManager]
    B --> E[render_execution_script]
    B --> F[transfer_sftp / transfer_cloud]
    F --> G[fire()]
    G --> H[check_job_status()]
    H --> I[download_results()]

    J[distribute.Cluster] --> B
```

---

## Core modules

| Module | Responsibility |
| --- | --- |
| `stackops.cluster.remote.models` | Dataclasses and aliases such as `RemoteStackOpsConfig`, `WorkloadParams`, `JobStatus`, and `ExecutionTimings` |
| `stackops.cluster.remote.job_params` | Converts a callable or script path into import and execution metadata |
| `stackops.cluster.remote.file_manager` | Defines the job-root layout, status files, and resource-lock bookkeeping |
| `stackops.cluster.remote.remote_machine` | High-level orchestration for generating, submitting, firing, checking, and downloading jobs |
| `stackops.cluster.remote.data_transfer` | SFTP and cloud-transfer helpers used by `RemoteMachine.submit()` |
| `stackops.cluster.remote.execution_script` | Template renderer for the generated Python wrapper |
| `stackops.cluster.remote.distribute` | Multi-host distribution utilities built around `RemoteMachine` |
| `stackops.cluster.remote.cloud_manager` | `CloudManager`: an rclone-synced job log and lock through which worker machines claim, fire, and track queued jobs |
| `stackops.utils.ssh_utils.ssh` | SSH transport, remote Python execution, remote shell execution, and file copy helpers |
| `stackops.utils.network.address` | Public-IP lookup and local IPv4 selection |
| `stackops.scripts.python.helpers.helpers_network.address_switch` | Public-IP rotation flow based on `warp-cli` |

---

## `RemoteStackOpsConfig`

`RemoteStackOpsConfig` is the typed job description consumed by `RemoteMachine`.

### Important fields

| Field | Purpose |
| --- | --- |
| `job_id` | Stable identifier used in job directories and status files |
| `base_dir` | Root directory for generated job artifacts |
| `description` | Free-form description copied into job metadata |
| `ssh_host` | SSH config alias or `user@host[:port]` target |
| `copy_repo`, `update_repo`, `install_repo` | Repo setup policy before the generated Python wrapper runs |
| `data` | List of paths stored with the config; the files and directories that are actually transferred are the `data` argument of `RemoteMachine` |
| `transfer_method` | `sftp` or `cloud` |
| `cloud_name` | Required when `transfer_method="cloud"` |
| `allowed_remotes` | Optional list of `user@hostname` names; `CloudManager` leaves the job queued on any machine that is not in it |
| `launch_method` | `remotely` or `cloud_manager`. Saved and reloaded with the config (another value raises `ValueError` on reload), but no code reads it, so it does not change how a job is launched |
| `kill_on_completion` | Boolean saved and reloaded with the config. No code reads it, so it has no effect |
| `interactive` | Runs the generated Python wrapper with `python -i` instead of `python` |
| `wrap_in_try_except` | Wraps the generated execution line in a try/except block |
| `parallelize`, `workload_params` | Split a callable into `ProcessPoolExecutor` work units |
| `lock_resources`, `max_simultaneous_jobs` | File-manager locking policy for the target machine |

Important current validation rules:

- `cloud_name` must be set for cloud transfers
- `interactive=True` with `lock_resources=True` prints a warning because an interactive job can hold its lock indefinitely

---

## `JobParams`

`JobParams` is the normalized execution payload used by the generated Python wrapper.

### Source forms

- `JobParams.from_script(path)` for script files
- `JobParams.from_callable(func)` for importable functions and bound methods

Current constraints:

- callables defined in `__main__` are rejected
- `<run_path>` callables are rewritten from their `__file__`
- `get_execution_line()` emits different code for plain calls, workload-aware calls, `parallelize=True` splits, and `wrap_in_try_except=True`

---

## `RemoteMachine`

`RemoteMachine` accepts one of three inputs:

- a script path
- a function
- a bound method

### Typical usage

```python
from stackops.cluster.remote.models import RemoteStackOpsConfig
from stackops.cluster.remote.remote_machine import RemoteMachine

config = RemoteStackOpsConfig(
    job_id="nightly-train",
    ssh_host="gpu-box",
    base_dir="~/tmp_results/remote_machines/jobs",
    transfer_method="sftp",
)

job = RemoteMachine(
    func="src/my_project/jobs/train.py",
    config=config,
    func_kwargs={"epochs": 10},
    data=["data/input.csv"],
)

job.run(run=True, show_scripts=False)
```

### Main methods

| Method | Purpose |
| --- | --- |
| `generate_scripts()` | Writes `job_params.json`, the generated Python wrapper, the shell launcher, the kwargs, file-manager, config, and remote-machine JSON files, and an initial `queued` status |
| `show_scripts()` | Prints the generated shell and Python sources with Rich |
| `submit()` | Transfers the job root with SFTP or prepends cloud-download commands to the shell launcher when `ssh_host` is set; local jobs only mark themselves submitted |
| `fire(run)` | Launches the generated shell script locally or through SSH |
| `run(run, show_scripts)` | Calls generate -> optional show -> submit -> fire |
| `check_job_status()` | Syncs remote logs when needed and resolves the results directory once the job finishes |
| `download_results(target)` | Downloads the resolved results path |
| `delete_remote_results()` | Deletes the remote results directory |

Current behavior worth knowing:

- the `run` flag accepted by `fire()` and `run()` is currently not used to suppress launch; those methods still fire the job
- direct `RemoteMachine(...)` construction initializes `FileManager` with `remote_machine_type="Linux"`, so the default generated launcher is the Unix shell variant
- a script job executes the script text and records `res = None`; a function job imports and calls the selected function with `func_kwargs`

---

## Generated file layout

`FileManager` gives each job a stable directory shape under `{base_dir}/queued/{job_id}/`:

```text
{base_dir}/queued/{job_id}/
├── data/
│   ├── file_manager.json
│   ├── func_kwargs.json
│   ├── job_params.json
│   ├── remote_machine.json
│   └── remote_machine_config.json
├── python/
│   └── cluster_wrap.py
├── shell/
│   └── cluster_script.sh
└── logs/
    ├── status.txt
    ├── pid.txt
    ├── start_time.txt
    ├── end_time.txt
    ├── error_message.txt
    └── results_folder_path.txt
```

`FileManager` also owns the queue, running, and history JSON files under `~/tmp_results/remote_machines/file_manager/`.

---

## Resource locking and status

When `lock_resources=True`, `FileManager.secure_resources()` uses shared JSON files to enforce `max_simultaneous_jobs`.

The current behavior is:

- waiting jobs are added to `queued_jobs.json`
- active jobs are tracked in `running_jobs.json`
- completed jobs append timing data to `history_jobs.json`
- blocked jobs sleep in 10-minute intervals while waiting for a slot

`get_job_status()` reads `logs/status.txt`, verifies the recorded PID with `psutil`, and marks a supposedly running job as failed if its process is gone or no longer matches the job id.

---

## Cluster distribution

`stackops.cluster.remote.distribute.Cluster` is the multi-host wrapper around `RemoteMachine`.

It:

- opens SSH connections to all requested hosts
- samples remote CPU and RAM
- computes normalized workload splits over an index range of `0..1000` with `MachineLoadCalculator`
- creates one `RemoteMachine` per host
- submits and fires those remote jobs
- saves cluster state to `{base_dir or ~/tmp_results/remote_machines}/job_id__{job_id}/cluster.json`

This is the path to use when the same callable should be partitioned across several machines instead of sent to just one host.

---

## SSH helper

`stackops.utils.ssh_utils.ssh.SSH` is the lower-level transport used by the remote layer.

`SSH.from_config_file(host)` calls the `SSH` constructor with the host string. The constructor parses it as an OpenSSH destination (`host`, `user@host`, `host:port`, `user@host:port`, or a bracketed `[host]:port`) and then asks OpenSSH itself (`ssh -G`) for the configuration that applies: host name, user, port, identity files, proxy command or jump host, and known-hosts settings. A user or port written in the destination wins over the configured one. A host key that is not in the known-hosts files has to be confirmed interactively before the connection is trusted. The class opens:

- a Paramiko SSH client
- an SFTP channel when possible
- a cached view of local and remote machine specs

Representative operations include:

- `run_shell_cmd_on_remote(...)`
- `run_py_remotely(...)`
- `copy_from_here(...)`
- `copy_to_here(...)`
- `send_ssh_key(...)`
- `restart_computer()`

---

## Networking helpers

### `utils.network.address`

- `get_public_ip_address()` installs `ipinfo` if needed, then shells out to `ipinfo myip --json`
- `get_all_ipv4_addresses()` returns `(interface, ip)` tuples for every local IPv4 address
- `select_lan_ipv4(prefer_vpn)` scores active interfaces and prefers physical RFC1918 LAN addresses; it returns `None` when no interface qualifies
- `get_all_interface_ipv4_addresses()` and `select_lan_interface_ipv4(prefer_vpn)` are the same two lookups returning `InterfaceIPv4Address` records (`interface`, `ipv4_address`, `mac_address`)

### `helpers_network.address_switch`

`switch_public_ip_address(max_trials, wait_seconds, target_ip_addresses)` installs `warp-cli` if needed, deletes the current WARP registration, registers a new one, reconnects, and repeatedly checks the public IP until it changes or matches a requested target list.

---

## See also

- [Sessions](sessions.md) for the backends that host launched work
- [Layouts](layouts.md) for the tab and layout schema used by terminal-oriented flows
- [CLI Terminal Reference](../../cli/terminal.md) for the end-user command layer

---

## API reference

## Remote models

::: stackops.cluster.remote.models
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Cloud manager

::: stackops.cluster.remote.cloud_manager
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Job parameters

::: stackops.cluster.remote.job_params
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Data transfer

::: stackops.cluster.remote.data_transfer
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Execution script renderer

::: stackops.cluster.remote.execution_script
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## File manager

::: stackops.cluster.remote.file_manager
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Remote machine

::: stackops.cluster.remote.remote_machine
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Cluster distributor

::: stackops.cluster.remote.distribute
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## SSH helper reference

::: stackops.utils.ssh_utils.ssh
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## SSH utility protocol

::: stackops.utils.ssh_utils.abc
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## SSH connection target

::: stackops.utils.ssh_utils.connection_target
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## OpenSSH destination parsing

::: stackops.utils.ssh_utils.open_ssh_command
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## OpenSSH config lookup

::: stackops.utils.ssh_utils.open_ssh_config
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Host key verification

::: stackops.utils.ssh_utils.host_key_verification
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## WSL SSH helpers

::: stackops.utils.ssh_utils.wsl_helper
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Address helpers

::: stackops.utils.network.address
    options:
      show_root_heading: true
      show_source: false
      members_order: source

## Address switching

::: stackops.scripts.python.helpers.helpers_network.address_switch
    options:
      show_root_heading: true
      show_source: false
      members_order: source
