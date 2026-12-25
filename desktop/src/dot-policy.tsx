import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FieldDescription, FieldGroup } from "@/components/ui/field";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { useLocale } from "./locale";
import { Notice } from "./shared";
import { SettingsHeading } from "./settings-heading";

const modes = ["approval", "full_auto", "autonomous"] as const;
export type DotPolicyMode = (typeof modes)[number];
export type DotPolicyState = {
  mode: DotPolicyMode | "custom"; effectiveMode: DotPolicyMode;
  valid: boolean; exists: boolean; canRestrict: boolean;
};
export type DotPolicyAPI = (request: {action:"read"|"restrict"}) =>
  Promise<{state: DotPolicyState; outcome:"read"|"cancelled"|"restricted"}>;
type Suffix = "title"|"scope"|"active"|"effective"|"invalid"|"custom"|"default"|"restrict"|
  "refresh"|"loading"|"saved"|"readError"|"writeError"|"modes"|"customMode"|
  DotPolicyMode|`detail.${DotPolicyMode}`;
export type DotPolicyT = (key:`dotPolicy.${Suffix}`, values?: Record<string,string>)=>string;
export function DotPolicy({api,t}:{api:DotPolicyAPI;t:DotPolicyT}) {
  useLocale();
  const [state,setState] = useState<DotPolicyState>();
  const [notice,setNotice] = useState<"saved"|"readError"|"writeError">();
  const [busy,setBusy] = useState(false);
  const epoch = useRef(0);
  const run = useCallback(async (action:"read"|"restrict") => {
    const id = ++epoch.current;
    setBusy(true); setNotice(undefined);
    try {
      const result = await api({action});
      if (id !== epoch.current) return;
      setState(result.state);
      if (result.outcome === "restricted") setNotice("saved");
    } catch {
      if (id !== epoch.current) return;
      setState(undefined);
      setNotice(action === "read" ? "readError" : "writeError");
    } finally {
      if (id === epoch.current) setBusy(false);
    }
  },[api]);
  useEffect(()=>{ void run("read"); return ()=>{epoch.current++;}; },[run]);
  return <FieldGroup aria-busy={busy}>
    <SettingsHeading heading={t("dotPolicy.title")} label={t("dotPolicy.refresh")}
      onAdd={()=>void run("read")} disabled={busy}/>
    <FieldDescription>{t("dotPolicy.scope")}</FieldDescription>
    {busy && <Spinner aria-label={t("dotPolicy.loading")}/>}
    {notice && <Notice text={t(`dotPolicy.${notice}`)} ok={notice==="saved"}/>}
    {state && <>
      <Item variant="outline" size="sm"><ItemContent data-copyable="" className="min-w-0 wrap-anywhere">
        <ItemTitle>{t("dotPolicy.active",{mode:t(state.mode==="custom"?"dotPolicy.customMode":`dotPolicy.${state.mode}`)})}</ItemTitle>
        {!state.valid ? <ItemDescription>{t("dotPolicy.invalid")}</ItemDescription> :
          !state.exists ? <ItemDescription>{t("dotPolicy.default")}</ItemDescription> :
          state.mode==="custom" ? <ItemDescription>{t("dotPolicy.custom",{mode:t(`dotPolicy.${state.effectiveMode}`)})}</ItemDescription> : null}
      </ItemContent></Item>
      {state.canRestrict && <Button type="button" variant="outline" size="sm" disabled={busy}
        onClick={()=>void run("restrict")}>{t("dotPolicy.restrict")}</Button>}
    </>}
    <ItemGroup aria-label={t("dotPolicy.modes")}>{modes.map(mode =>
      <Item key={mode} variant="outline" size="sm"><ItemContent className="min-w-0 wrap-anywhere" data-copyable="">
        <ItemTitle>{t(`dotPolicy.${mode}`)}</ItemTitle><ItemDescription>{t(`dotPolicy.detail.${mode}`)}</ItemDescription>
      </ItemContent></Item>)}</ItemGroup>
  </FieldGroup>;
}
