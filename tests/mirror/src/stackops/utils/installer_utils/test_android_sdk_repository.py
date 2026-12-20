import io
import zipfile
from pathlib import Path

import pytest

from stackops.utils.installer_utils.android_sdk_repository import (
    ANDROID_REPOSITORY_BASE_URL,
    _extract_zip_preserving_permissions,
    resolve_android_sdk_archive,
)


SAMPLE_REPOSITORY_XML: bytes = b"""<?xml version="1.0" encoding="UTF-8"?>
<sdk:sdk-repository xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03">
  <channel id="channel-0">stable</channel>
  <channel id="channel-1">beta</channel>
  <channel id="channel-2">dev</channel>
  <channel id="channel-3">canary</channel>
  <remotePackage path="platform-tools">
    <revision><major>37</major><minor>0</minor><micro>3</micro></revision>
    <channelRef ref="channel-0"/>
    <archives>
      <archive>
        <complete><checksum>e1579b288a7ae4e9bc28dedec6a154d78b3c04ed</checksum><url>platform-tools_r37.0.3-linux.zip</url></complete>
        <host-os>linux</host-os>
      </archive>
      <archive>
        <complete><checksum>d48920e2650321710b4d15d3acd9e277d59cd55b</checksum><url>platform-tools_r37.0.3-darwin.zip</url></complete>
        <host-os>macosx</host-os>
      </archive>
      <archive>
        <complete><checksum>7fea85bc18d0480bc81d3603952d666f49496e5a</checksum><url>platform-tools_r37.0.3-win.zip</url></complete>
        <host-os>windows</host-os>
      </archive>
    </archives>
  </remotePackage>
  <remotePackage path="platform-tools">
    <revision><major>37</major><minor>0</minor><micro>4</micro></revision>
    <channelRef ref="channel-2"/>
    <archives>
      <archive>
        <complete><checksum>ea47cb02c83c6194957d618fe62c3d68bccd7f38</checksum><url>platform-tools_r37.0.4-linux.zip</url></complete>
        <host-os>linux</host-os>
      </archive>
      <archive>
        <complete><checksum>d3a7b6bec229a1f6d4a820ca5b22eefbafdeb08f</checksum><url>platform-tools_r37.0.4-darwin.zip</url></complete>
        <host-os>macosx</host-os>
      </archive>
      <archive>
        <complete><checksum>1f41bf0a29e264e62226a9800c7e5b7c0f2b39e8</checksum><url>platform-tools_r37.0.4-win.zip</url></complete>
        <host-os>windows</host-os>
      </archive>
    </archives>
  </remotePackage>
  <remotePackage path="cmdline-tools;23.0">
    <revision><major>23</major><minor>0</minor><micro>0</micro></revision>
    <channelRef ref="channel-0"/>
    <archives>
      <archive>
        <complete><checksum>1111111111111111111111111111111111111111</checksum><url>commandlinetools-linux-16111833_latest.zip</url></complete>
        <host-os>linux</host-os>
      </archive>
    </archives>
  </remotePackage>
  <remotePackage path="cmdline-tools;latest">
    <revision><major>24</major><minor>0</minor><micro>0</micro></revision>
    <channelRef ref="channel-0"/>
    <archives>
      <archive>
        <complete><checksum>2222222222222222222222222222222222222222</checksum><url>commandlinetools-linux-17093898_latest.zip</url></complete>
        <host-os>linux</host-os>
      </archive>
      <archive>
        <complete><checksum>3333333333333333333333333333333333333333</checksum><url>commandlinetools-mac_x86_64-17093898_latest.zip</url></complete>
        <host-os>macosx</host-os>
        <host-arch>x64</host-arch>
      </archive>
      <archive>
        <complete><checksum>4444444444444444444444444444444444444444</checksum><url>commandlinetools-mac_arm64-17093898_latest.zip</url></complete>
        <host-os>macosx</host-os>
        <host-arch>aarch64</host-arch>
      </archive>
      <archive>
        <complete><checksum>5555555555555555555555555555555555555555</checksum><url>commandlinetools-win-17093898_latest.zip</url></complete>
        <host-os>windows</host-os>
      </archive>
    </archives>
  </remotePackage>
</sdk:sdk-repository>
"""


def test_platform_tools_defaults_to_stable_and_supports_canary_and_exact_version() -> None:
    stable = resolve_android_sdk_archive(
        xml_bytes=SAMPLE_REPOSITORY_XML,
        package_kind="platform-tools",
        operating_system="linux",
        architecture="amd64",
        requested_version=None,
    )
    assert stable.version == "37.0.3"
    assert stable.channel_id == "channel-0"
    assert stable.url == f"""{ANDROID_REPOSITORY_BASE_URL}platform-tools_r37.0.3-linux.zip"""

    canary = resolve_android_sdk_archive(
        xml_bytes=SAMPLE_REPOSITORY_XML,
        package_kind="platform-tools",
        operating_system="linux",
        architecture="amd64",
        requested_version="canary",
    )
    assert canary.version == "37.0.4"
    assert canary.channel_id == "channel-2"
    assert canary.url == f"""{ANDROID_REPOSITORY_BASE_URL}platform-tools_r37.0.4-linux.zip"""

    pinned = resolve_android_sdk_archive(
        xml_bytes=SAMPLE_REPOSITORY_XML,
        package_kind="platform-tools",
        operating_system="windows",
        architecture="amd64",
        requested_version="r37.0.4",
    )
    assert pinned.version == "37.0.4"
    assert pinned.url == f"""{ANDROID_REPOSITORY_BASE_URL}platform-tools_r37.0.4-win.zip"""

    with pytest.raises(ValueError, match="not found"):
        resolve_android_sdk_archive(
            xml_bytes=SAMPLE_REPOSITORY_XML,
            package_kind="platform-tools",
            operating_system="linux",
            architecture="amd64",
            requested_version="99.9.9",
        )


def test_cmdline_tools_selects_macos_architecture_and_exact_version() -> None:
    mac_arm64 = resolve_android_sdk_archive(
        xml_bytes=SAMPLE_REPOSITORY_XML,
        package_kind="cmdline-tools",
        operating_system="darwin",
        architecture="arm64",
        requested_version=None,
    )
    assert mac_arm64.package_path == "cmdline-tools;latest"
    assert mac_arm64.url == f"""{ANDROID_REPOSITORY_BASE_URL}commandlinetools-mac_arm64-17093898_latest.zip"""

    mac_amd64 = resolve_android_sdk_archive(
        xml_bytes=SAMPLE_REPOSITORY_XML,
        package_kind="cmdline-tools",
        operating_system="darwin",
        architecture="amd64",
        requested_version=None,
    )
    assert mac_amd64.url == f"""{ANDROID_REPOSITORY_BASE_URL}commandlinetools-mac_x86_64-17093898_latest.zip"""

    pinned = resolve_android_sdk_archive(
        xml_bytes=SAMPLE_REPOSITORY_XML,
        package_kind="cmdline-tools",
        operating_system="linux",
        architecture="amd64",
        requested_version="23.0",
    )
    assert pinned.package_path == "cmdline-tools;23.0"
    assert pinned.version == "23.0.0"


def test_extract_zip_rejects_path_traversal(tmp_path: Path) -> None:
    zip_path = tmp_path.joinpath("evil.zip")
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("../escape.txt", "nope")
    zip_path.write_bytes(buffer.getvalue())

    with pytest.raises(ValueError, match="Unsafe archive path"):
        _extract_zip_preserving_permissions(zip_path=zip_path, destination_dir=tmp_path.joinpath("out"))
