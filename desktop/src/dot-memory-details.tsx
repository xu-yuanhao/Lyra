import { useEffect, useId, useState } from "react";
import { Field, FieldGroup } from "@/components/ui/field";
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Choices } from "./settings-choice";
import { Notice } from "./shared";
import { useLocale } from "./locale";

const metrics = ["ftsScore","vectorScore","metadataRelevance","confidenceBoost","accessFrequencyBoost","graphBoost","recencyBoost","decayPenalty","contradictionPenalty","finalScore","halfLifeDays","ageDays","retention"] as const;
type Metric = (typeof metrics)[number];
const matches = ["fts","vector","metadata","graph"] as const;
type Match = (typeof matches)[number];
type Suffix = Metric | Match | "turn" | "turnNumber" | "selected" | "noTurns" | "empty" | "noRecord" | "scopeGlobal" | "scopeProject" | "score" | "match" | "pair" | "reveal" | "unavailable" | "denied" | "failed" | "retry" | "loading";
export type DotMemoryKey = `dotMemoryDetails.${Suffix}`;
export type DotMemoryT = (key: DotMemoryKey, values?: Record<string, unknown>) => string;
export type DotExportFile = { ticket: string; name: string };
type Selected = {id:string;fact:string;scope:"global"|"project";factors:{key:Metric;value:number}[];matchedBy:string[];score?:number};
type Explanation = {turnId: string; selected: Selected[]; notRecorded: boolean};
export interface DotMemoryAPI {
  (req:{action:"turns"; sessionId:string}): Promise<{turns:string[]}>;
  (req:{action:"explain"; sessionId:string;turnId:string}): Promise<Explanation>;
  (req:{action:"reveal";ticket:string}): Promise<{revealed:true}>;
}
type Common = {api:DotMemoryAPI;t:DotMemoryT};
type Props = Common & {sessionId:string};
function EmptyState({text}:{text:string}) {
  return <Empty><EmptyHeader><EmptyDescription>{text}</EmptyDescription></EmptyHeader></Empty>;
}
function Failure({retry,t}:{retry:()=>void;t:DotMemoryT}) {
  return <Field><Notice text={t("dotMemoryDetails.failed")} /><Button size="sm" variant="outline" onClick={retry}>{t("dotMemoryDetails.retry")}</Button></Field>;
}
function TurnResult({sessionId,turnId,api,t}:Props & {turnId:string}) {
  const locale=useLocale();
  const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<Explanation|null>();
  useEffect(()=>{
    let live=true;
    setResult(undefined);
    void api({action:"explain",sessionId,turnId}).then(data=>{if(live)setResult(data);},()=>{if(live)setResult(null);});
    return ()=>{live=false;};
  },[sessionId,turnId,api,retry]);
  if(result===undefined) return <Spinner aria-label={t("dotMemoryDetails.loading")}/>;
  if(!result) return <Failure t={t} retry={()=>setRetry(n=>n+1)}/>;
  if(!result.selected.length) return <EmptyState text={t(result.notRecorded?"dotMemoryDetails.noRecord":"dotMemoryDetails.empty")}/>;
  const number = new Intl.NumberFormat(locale,{maximumFractionDigits:4});
  const pair=(label:string,value:string)=>t("dotMemoryDetails.pair",{label,value});
  return <ItemGroup aria-label={t("dotMemoryDetails.selected")}>{result.selected.map(row=>{
    const lines = [t(row.scope==="global"?"dotMemoryDetails.scopeGlobal":"dotMemoryDetails.scopeProject")];
    if(row.score!=null) lines.push(pair(t("dotMemoryDetails.score"),number.format(row.score)));
    if(row.matchedBy.length) lines.push(pair(t("dotMemoryDetails.match"),new Intl.ListFormat(locale).format(row.matchedBy.map(m=>matches.includes(m as Match)?t(`dotMemoryDetails.${m as Match}`):m))));
    for(const f of row.factors) lines.push(pair(t(`dotMemoryDetails.${f.key}`),number.format(f.value)));
    return <Item key={row.id} variant="outline" size="sm"><ItemContent className="min-w-0 wrap-anywhere" data-copyable=""><ItemTitle>{t("dotMemoryDetails.selected")}</ItemTitle><div className="whitespace-pre-wrap">{row.fact}</div><div className="whitespace-pre-wrap">{lines.join("\n")}</div></ItemContent></Item>;
  })}</ItemGroup>;
}
function SessionDetails({sessionId,api,t}:Props) {
  useLocale();
  const id=useId();
  const [retry,setRetry]=useState(0),[turns,setTurns]=useState<string[]|null>(),[turn,setTurn]=useState("");
  useEffect(()=>{
    let live=true;
    setTurns(undefined);setTurn("");
    void api({action:"turns",sessionId}).then(({turns})=>{if(live){setTurns(turns);setTurn(turns.at(-1)??"");}},()=>{if(live)setTurns(null);});
    return ()=>{live=false;};
  },[sessionId,api,retry]);
  if(turns===undefined)return <Spinner aria-label={t("dotMemoryDetails.loading")}/>;
  if(!turns)return <Failure t={t} retry={()=>setRetry(n=>n+1)}/>;
  if(!turns.length)return <EmptyState text={t("dotMemoryDetails.noTurns")}/>;
  return <FieldGroup>
    <Choices id={id} label={t("dotMemoryDetails.turn")} value={turn} change={setTurn} items={Object.fromEntries(turns.map((x,i)=>[x,t("dotMemoryDetails.turnNumber",{number:i+1})]))}/>
    {turn && <TurnResult key={turn} sessionId={sessionId} turnId={turn} api={api} t={t}/>}
  </FieldGroup>;
}
export function DotMemoryDetails(props:Props) { return <SessionDetails key={props.sessionId} {...props}/>; }
export function DotMemoryExportFiles({files,api,t}:Common & {files:DotExportFile[]}) {
  useLocale();
  return <ItemGroup>{files.map(file=><ExportFile key={file.ticket} file={file} api={api} t={t}/>)}</ItemGroup>;
}
function ExportFile({file,api,t}:Common & {file:DotExportFile}) {
  const [busy,setBusy]=useState(false),[lost,setLost]=useState(false);
  return <Item size="sm" variant="outline"><ItemContent className="min-w-0 wrap-anywhere" data-copyable=""><div>{file.name}</div>{lost && <Notice text={t("dotMemoryDetails.unavailable")}/>}</ItemContent><ItemActions><Button
    size="sm" variant="outline" disabled={busy} onClick={async()=>{setBusy(true);setLost(false);try{await api({action:"reveal",ticket:file.ticket});}catch{setLost(true);}finally{setBusy(false);}}}>{t("dotMemoryDetails.reveal")}</Button></ItemActions></Item>;
}
