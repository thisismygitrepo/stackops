import { useState } from "react";
import { CopyButton, useConcealed } from "./login_values";
import { Eye } from "./pair_rows";
import { type BitwardenField, readValue } from "./bitwarden_api";
import type * as Wire from "../../../../api/contracts";
import { avatar, highlight, iconButton, pill } from "../../widgets";
import { relativeTime } from "../../words";
import { hostOf } from "./bitwarden_words";
import { MASK } from "./words";

const FIELD_WORDS = { password: "password", username: "user name", code: "one-time code", notes: "note" };
function copyButton(item: Wire.BitwardenItemView, field: BitwardenField, label?: string) {
  return <CopyButton name={`${FIELD_WORDS[field]} of ${item.name}`} read={signal => readValue(item.id, field, signal)} label={label} />;
}

function SecretLine({ item, field, label }: { item: Wire.BitwardenItemView; field: BitwardenField; label: string }) {
  const { shown, waiting, toggle } = useConcealed(signal => readValue(item.id, field, signal));
  return (
    <li>
      <span className="dim">{label}</span>
      <code className={`vault-bw-value${shown === undefined ? " covered" : ""}`}>{shown ?? MASK}</code>
      <span className="vault-bw-line-actions">
        <Eye label={`the ${FIELD_WORDS[field]}`} disabled={waiting} open={shown !== undefined} toggle={toggle} />
        {copyButton(item, field)}
      </span>
    </li>
  );
}

export function ItemRow({ item, term }: { item: Wire.BitwardenItemView; term: string }) {
  const [open, setOpen] = useState(false);
  const toggle = () => setOpen(value => !value);
  const details = (
    <ul className="vault-bw-details">
      {item.username && (
        <li>
          <span className="dim">User name</span>
          <code className="vault-bw-value">{item.username}</code>
          <span className="vault-bw-line-actions">{copyButton(item, "username")}</span>
        </li>
      )}
      {item.has_password && <SecretLine item={item} field="password" label="Password" />}
      {item.has_code && <SecretLine item={item} field="code" label="One-time code" />}
      {item.has_notes && <SecretLine item={item} field="notes" label="Note" />}
      {item.urls.length > 0 && (
        <li>
          <span className="dim">{item.urls.length === 1 ? "Web address" : "Web addresses"}</span>
          <span className="vault-bw-links">
            {item.urls.map((address, index) =>
              /^https?:\/\//i.test(address) ? (
                <a key={index} className="link" href={address} target="_blank" rel="noreferrer">
                  {address}
                </a>
              ) : (
                <span key={index}>{address}</span>
              ),
            )}
          </span>
        </li>
      )}
      {item.changed && (
        <li>
          <span className="dim">Changed</span>
          <span>{relativeTime(item.changed)}</span>
        </li>
      )}
    </ul>
  );
  const fold = iconButton("down", `Show more of ${item.name}`, event => {
    event.stopPropagation();
    toggle();
  });
  return (
    <li className={`vault-bw-item${open ? " open" : ""}`} data-id={item.id}>
      <div className="vault-bw-item-line" onClick={toggle}>
        {avatar(item.name, 36)}
        <span className="vault-bw-item-text">
          <strong>
            {highlight(item.name, term)}
            {item.favorite && (
              <span className="vault-bw-star" title="A favourite in Bitwarden">
                ★
              </span>
            )}
          </strong>
          <span>
            {item.username ? highlight(item.username, term) : <em>{item.kind === "login" ? "No user name" : "Not a login"}</em>}
            {item.urls[0] && (
              <span className="dim">
                {" · "}
                {highlight(hostOf(item.urls[0]), term)}
              </span>
            )}
          </span>
        </span>
        <span className="vault-bw-item-pills">
          {item.kind !== "login" &&
            pill(item.kind === "note" ? "Note" : item.kind === "card" ? "Card" : item.kind === "identity" ? "Identity" : "Other")}
        </span>
        <span className="vault-bw-item-actions">
          {item.has_code && copyButton(item, "code", "Code")}
          {item.username && copyButton(item, "username", "User name")}
          {item.has_password && copyButton(item, "password", "Password")}
          {fold}
        </span>
      </div>
      {open && details}
    </li>
  );
}
