// The self-check in Norwegian. The report is made in English (server/doctor.js); here each line is matched and translated.
// A line without a translation is shown in English. test/self-check-norwegian.test.js fails if one is missing.
const NO_AREAS={Files:'Filer',Settings:'Innstillinger',Backups:'Kopier',History:'Historikk',Decisions:'Avgjørelser',Shortcuts:'Snarveier'};
const NO_WORDS={'just now':'akkurat nå',on:'på',off:'av',present:'finnes','not found':'finnes ikke','points to another folder (run Setup again)':'peker til en annen mappe (kjør Setup på nytt)','on, but for another folder (run Setup again)':'på, men for en annen mappe (kjør Setup på nytt)',notification:'varsler',stop:'stopp',approvals:'godkjenninger',unknown:'ukjent','no answer':'svarer ikke'};
const noWord=w=>{const m=/^(\d+) (min|h|days) ago$/.exec(w);return m?`for ${m[1]} ${{min:'min',h:'t',days:'dager'}[m[2]]} siden`:Object.hasOwn(NO_WORDS,w)?NO_WORDS[w]:w;};
const noList=s=>s.split(', ').map(noWord).join(', ');
const NO_CHECK=[
  [/^(Agent Office \S+, Node\.js \S+) \(needs (\d+) or newer\)(, .+)$/,'$1 (trenger $2 eller nyere)$3'],[/^Agent Office \S+, Node\.js .+$/,'$&'],
  [/^Custom locations set: (.+)$/,'Egne plasseringer er satt: $1'],
  [/^Missing from (.+): (.+)\. Unzip Agent Office again\.$/,'Mangler i $1: $2. Pakk ut Agent Office på nytt.'],[/^Agent Office folder: (.+)$/,'Mappen til Agent Office: $1'],
  [/^Data folder: (.+) \(writable\)$/,'Datamappe: $1 (kan skrives til)'],[/^The data folder (.+) can't be written \((.+)\)\. .+$/,'Datamappen $1 kan ikke skrives til ($2). Innstillinger og historikk blir ikke lagret.'],
  [/^No settings saved yet: .+$/,'Ingen innstillinger er lagret ennå: standardteamet brukes.'],
  [/^config\.json is damaged\. .+$/,'config.json er skadet. Agent Office bruker standardteamet med personvernmodus på, og overskriver ikke filen. Lagre i Agenter eller Innstillinger for å erstatte den.'],
  [/^config\.json has problems, .+$/,'config.json har feil, så standardteamet brukes med personvernmodus på:'],
  [/^(\d+) agents \((\d+) at desks, (\d+) confidential\), (\d+) assignment rules, privacy mode (\w+), approve from your office (\w+)$/,(m,a,b,c,d,e,f)=>`${a} agenter (${b} ved pulter, ${c} konfidensielle), ${d} tildelingsregler, personvernmodus ${noWord(e)}, godkjenning fra kontoret ${noWord(f)}`],
  [/^No assignment rules yet: .+$/,'Ingen tildelingsregler ennå: alle økter venter i Økter uten agent til du tildeler dem.'],
  [/^Agent Office (\S+) is running on port (\d+)\.$/,'Agent Office $1 kjører på port $2.'],[/^Port (\d+) is free\. .+$/,'Port $1 er ledig. Agent Office kjører ikke nå.'],
  [/^Another program is using port (\d+) \((.+)\)\. .+$/,(m,p,s)=>`Et annet program bruker port ${p} (${noWord(s)}). Lukk det, eller start Agent Office med --port og sett AGENT_OFFICE_PORT for hooks.`],
  [/^No logs found in (.+)\. Use (.+) once on this PC, or set (\S+) if its folder is elsewhere\.$/,'Ingen logger funnet i $1. Bruk $2 én gang på denne PC-en, eller sett $3 hvis mappen ligger et annet sted.'],
  [/^Log folder found \((.+)\), but no session in the last 7 days\.$/,'Loggmappen er funnet ($1), men ingen økter de siste 7 dagene.'],
  [/^(\d+) session\(s\) in the last 7 days( \(.+?\))?(?:, (\d+) unreadable line\(s\))?\.$/,(m,n,apps,bad)=>`${n} økt(er) de siste 7 dagene${apps||''}${bad?`, ${bad} uleselig(e) linje(r)`:''}.`],
  [/^Newest session (.+?)\. Checked the (\d+) newest: (\d+) lines, (\d+) events(?:, model (.+))?\.$/,(m,t,n,l,e,mod)=>`Nyeste økt ${noWord(t)}. Sjekket de ${n} nyeste: ${l} linjer, ${e} hendelser${mod?', modell '+mod:''}.`],
  [/^(\d+) session\(s\) not checked because .+$/,'$1 økt(er) er ikke sjekket fordi de er konfidensielle eller utelatt.'],[/^Tools shown as "Using …": (.+)$/,'Verktøy som vises som «Bruker …»: $1'],[/^Line types with no activity: (.+)$/,'Linjetyper uten aktivitet: $1'],
  [/^Not connected: ChatGPT has .+$/,'Ikke tilkoblet: ChatGPT har ingen støttet lokal tilgang.'],
  [/^Claude Code's settings\.json can't be read \((.+)\)\. Agent Office .+$/,'Claude Codes settings.json kan ikke leses ($1). Agent Office endrer den ikke før den er gyldig JSON.'],
  [/^Approve from your office is on, but .+$/,'Godkjenning fra kontoret er på, men hooks for Claude Code er ikke installert, så ingen forespørsler når Agent Office. Kjør Setup.'],[/^Claude Code hooks are not installed .+$/,'Hooks for Claude Code er ikke installert (valgfritt: trengs for å se og svare på forespørsler).'],
  [/^Claude Code hooks point to another folder .+$/,'Hooks for Claude Code peker til en annen mappe eller en eldre versjon. Kjør Setup på nytt fra denne mappen.'],[/^Found: (.+)$/,'Fant: $1'],
  [/^Hooks are installed, but the hook secret is missing\. .+$/,'Hooks er installert, men hemmeligheten de bruker mangler. Start Agent Office én gang, eller kjør Setup på nytt.'],[/^Installed for (.+), with the hook secret in place\.$/,(m,l)=>`Installert for ${noList(l)}, og hemmeligheten er på plass.`],
  [/^(\d+) other PermissionRequest hook\(s\) .+$/,'$1 annen/andre PermissionRequest-hook(s) er også installert. Hvis en av dem svarer først, brukes ikke svaret fra Agent Office.'],
  [/^No backups of Claude Code settings yet .+$/,'Ingen sikkerhetskopier av Claude Code-innstillingene ennå (en lages før hver endring).'],
  [/^(\d+) backup\(s\) of Claude Code settings, newest (.+?)(?:; (\d+) changed or unreadable, which restore will refuse)?\.$/,(m,n,t,d)=>`${n} sikkerhetskopi(er) av Claude Code-innstillingene, nyeste ${noWord(t)}${d?`; ${d} er endret eller uleselig og kan ikke gjenopprettes`:''}.`],
  [/^(\d+) day\(s\) of activity history since (\S+), kept for (\d+) days\.$/,'$1 dag(er) med aktivitetshistorikk siden $2, beholdes i $3 dager.'],[/^No activity history yet\. Kept for (\d+) days\.$/,'Ingen aktivitetshistorikk ennå. Beholdes i $1 dager.'],[/^(\d+) decision log entries, kept for (\d+) days\.$/,'$1 oppføringer i avgjørelsesloggen, beholdes i $2 dager.'],
  [/^The shortcuts could not be checked\.$/,'Snarveiene kunne ikke sjekkes.'],[/^Desktop shortcut (.+); start with Windows (.+)\.$/,(m,a,b)=>`Snarvei på skrivebordet ${noWord(a)}; start med Windows ${noWord(b)}.`]
];
function checkLine(s){
  if(Object.hasOwn(NO,s))return NO[s];
  for(const list of [NO_CHECK,NO_LABELS])for(const [re,to] of list)if(re.test(s))return s.replace(re,to);
  return null;
}
// The whole report as text, laid out like the English one.
function reportText(r){
  const tag={ok:'[ ok ]',warn:'[advarsel]',fail:'[FEIL]',info:'[info]'},T=s=>{const t=checkLine(s);return t==null?s:t;};
  const lines=[`Selvsjekk av Agent Office, ${r.createdAt}`,'Brukermappen din vises som ~. Instruksjoner, kommandoer, filnavn og prosjektnavn er ikke med.',''];
  for(const c of r.checks){lines.push(`${tag[c.level].padEnd(10)} ${(NO_AREAS[c.area]||c.area).padEnd(13)} ${T(c.text)}`);for(const d of c.details)lines.push(' '.repeat(25)+T(d));}
  lines.push('',r.problems||r.warnings?`${r.problems} problem(er), ${r.warnings} advarsel/advarsler.`:'Alt Agent Office trenger, er på plass.');
  return lines.join('\n')+'\n';
}
