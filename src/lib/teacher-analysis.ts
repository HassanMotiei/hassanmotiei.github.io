// @ts-nocheck
/* Ported verbatim from the classic index.html teacher-analysis engine
   (extractVocab / dictEntry / grammar-pattern classifier v2 / buildStructure / pickExample).
   Kept as-is so the card back shows the same 8-part analysis as the classic app. */
import { dictionaryEntries } from "@/lib/course-data";

const DICT: Record<string, { fa: string; pron: string; syn: string; ant: string }> = {};
for (const entry of dictionaryEntries) {
  DICT[entry.word] = { fa: entry.meaning, pron: entry.pron, syn: entry.syn || "-", ant: entry.ant || "-" };
}

let __dictKeysByLength=null;
function extractVocab(sentence){
  let s = " " + sentence.toLowerCase().replace(/[.,!?;:]/g,"") + " ";
  const keys = __dictKeysByLength || (__dictKeysByLength = Object.keys(DICT).sort((a,b)=>b.length-a.length));
  const found = [];
  for(const k of keys){
    const pattern = " " + k.toLowerCase() + " ";
    const idx = s.indexOf(pattern);
    if(idx !== -1){
      found.push(k);
      s = s.slice(0,idx) + " " + " ".repeat(pattern.length-2) + " " + s.slice(idx+pattern.length);
    }
  }
  found.sort((a,b)=> sentence.toLowerCase().indexOf(a.toLowerCase()) - sentence.toLowerCase().indexOf(b.toLowerCase()));
  return found.slice(0,5).map(k=>({word:k, ...dictEntry(k)}));
}

/* A few DICT entries have more than one distinct meaning (e.g. "leave" = time off vs. to depart).
   Those are stored as an array of sense-objects so neither meaning is silently lost.
   This helper normalizes any DICT entry (single-sense object OR multi-sense array) into the
   single {fa, pron, syn, ant} shape that vocabulary rendering already expects, by merging
   all senses into one display string instead of discarding all but one. */
function dictEntry(key){
  const raw = DICT[key];
  if(Array.isArray(raw)){
    const fa = raw.map(s=>s.fa).filter(Boolean).join(" / ");
    const pron = raw[0].pron;
    const syn = [...new Set(raw.map(s=>s.syn).filter(v=>v && v!=="-"))].join(", ") || "-";
    const ant = [...new Set(raw.map(s=>s.ant).filter(v=>v && v!=="-"))].join(", ") || "-";
    return {fa, pron, syn, ant};
  }
  return raw;
}

// ---- Grammar-pattern classifier v2 ----
const IRREG_PP = new Set(["been","done","given","taken","written","made","built","sold","bought",
"taught","sent","seen","known","gone","said","told","held","put","cut","set","run","chosen",
"driven","spoken","broken","shown","thrown","drawn","grown","worn","torn","born","hidden",
"forgiven","gotten","got","understood","kept","left","felt","met","found","heard","brought",
"caught","fought","thought","sought","stood","cost","hurt","hit","let","read","paid","laid",
"meant","spent","lent","kept","slept","wept","swept","bent","lost","won","sat","forgotten",
"begun","drunk","sung","swum","rung","come","become","fed","led","bred","sped","fled","bled",
"stuck","struck","stung","swung","hung","dug","spun","shot","split","burst","cast","beat",
"woken","frozen","stolen","risen","ridden","bitten","forbidden","fallen","eaten","shaken",
"mistaken","proven","withdrawn","overtaken","undertaken","sworn","borne","done"]);

const STATIVE_ADJ = new Set(["married","tired","interested","bored","excited","worried","surprised",
"pleased","done","open","closed","finished","lost","engaged","qualified","experienced",
"determined","relaxed","stressed","concerned","satisfied"]);

const MODALS = new Set(["can","could","may","might","must","should","would","will","shall"]);
const IRREG_PAST = new Set(["went","saw","had","did","said","got","made","took","came","knew",
"thought","gave","found","told","became","showed","left","felt","brought","began","kept","held",
"wrote","stood","heard","meant","sat","spoke","paid","met","set","learnt","learned","ran","led",
"grew","chose","broke","bought","caught","taught","drew","drove","spent","built","sold","sent",
"understood","won","cost","lost","put","cut","hit","shut","read","let","stole","ate",
"drank","flew","forgot","hid","killed","married","invited","revoked","captured","cancelled",
"canceled","postponed","cashed","informed","cooked","painted","exported","called","kidnapped",
"checked","cleaned","booked","memorized","hospitalized","arrived","studied","owed","mistook",
"woke","froze","rose","rode","bit","forbade","fell","shook","proved","withdrew","overtook",
"undertook","swore","bore","tore","wore","dug","bled","bred","fled","fed","sped","stuck",
"struck","stung","swung","hung","spun","shot","split","burst","cast","beat","sang","swam","rang",
"shrank","threw","blew","wove","slid"]);
const BE_FORMS = new Set(["is","are","am","was","were","be","been","being"]);
const DO_FORMS = new Set(["do","does","did"]);
const SUBJ_PRONOUNS = new Set(["i","you","he","she","it","we","they"]);
const WH_WORDS = new Set(["what","who","whom","where","when","how","why","whose","which"]);
const DETERMINERS = new Set(["the","a","an","this","that","these","those","my","your","his","her",
"its","our","their","some","any","no","one","two","three","four","five"]);
const ADVERB_GAP = new Set(["not","never","ever","already","just","yet","still","always","often",
"sometimes","really","currently","right","also","only","actually","probably","definitely","certainly"]);
// Participles that are (almost) always intransitive -- these can't be the "done to it" complement of
// a causative "have/get X done", so a determiner+noun immediately before one of them in a question
// almost always means the noun is actually a question-inverted SUBJECT ("Where has your father gone?"),
// not a causative object.
const INTRANSITIVE_ONLY = new Set(["gone","come","arrived","happened","occurred","died","fallen",
"disappeared","grown","gone","risen","sunk","woken","slept","sat","stood","run"]);

const CONTRACTIONS = {
  "don't":{base:"do",neg:true}, "doesn't":{base:"does",neg:true}, "didn't":{base:"did",neg:true},
  "isn't":{base:"is",neg:true}, "aren't":{base:"are",neg:true}, "wasn't":{base:"was",neg:true},
  "weren't":{base:"were",neg:true}, "haven't":{base:"have",neg:true}, "hasn't":{base:"has",neg:true},
  "hadn't":{base:"had",neg:true}, "won't":{base:"will",neg:true}, "wouldn't":{base:"would",neg:true},
  "can't":{base:"can",neg:true}, "cannot":{base:"can",neg:true}, "couldn't":{base:"could",neg:true},
  "shouldn't":{base:"should",neg:true}, "mustn't":{base:"must",neg:true}, "mightn't":{base:"might",neg:true},
  "shan't":{base:"shall",neg:true},
  "i'm":{base:"am",subj:"i"}, "you're":{base:"are",subj:"you"}, "we're":{base:"are",subj:"we"},
  "they're":{base:"are",subj:"they"}, "he's":{base:"is",subj:"he"}, "she's":{base:"is",subj:"she"},
  "it's":{base:"is",subj:"it"},
  "i've":{base:"have",subj:"i"}, "you've":{base:"have",subj:"you"}, "we've":{base:"have",subj:"we"},
  "they've":{base:"have",subj:"they"},
  "i'll":{base:"will",subj:"i"}, "you'll":{base:"will",subj:"you"}, "we'll":{base:"will",subj:"we"},
  "they'll":{base:"will",subj:"they"}, "he'll":{base:"will",subj:"he"}, "she'll":{base:"will",subj:"she"},
  "i'd":{base:"would",subj:"i"}, "you'd":{base:"would",subj:"you"}, "we'd":{base:"would",subj:"we"},
  "they'd":{base:"would",subj:"they"}, "he'd":{base:"would",subj:"he"}, "she'd":{base:"would",subj:"she"},
};

function isParticiple(w){
  if(!w) return false;
  const p = w.toLowerCase().replace(/[.,!?;:]/g,"");
  if(p==="use") return false;
  if(IRREG_PP.has(p)) return true;
  if(/^[a-z]+ed$/.test(p) && p.length>3) return true;
  return false;
}
function isBaseVerbGuess(w){
  if(!w) return false;
  const p = w.toLowerCase().replace(/[.,!?;:]/g,"");
  if(!p) return false;
  if(BE_FORMS.has(p)||DO_FORMS.has(p)||MODALS.has(p)) return false;
  if(["have","has","had"].includes(p)) return false;
  if(SUBJ_PRONOUNS.has(p)||DETERMINERS.has(p)) return false;
  if(/ed$/.test(p)) return false;
  return true;
}

function norm(raw){
  if(!raw) return "";
  const p = raw.toLowerCase().replace(/[.,!?;:]/g,"");
  if(p==="gonna") return "going_to"; // single-token stand-in for the two-token "going to"
  if(CONTRACTIONS[p]) return CONTRACTIONS[p].base;
  return p;
}

function tokenize(enOriginal){
  const withoutStars = enOriginal.replace(/^\*\*\s*/, "");
  // Final Review items sometimes present two "A / B" alternates (either two full alternate
  // sentences, or a short word/phrase swap with a shared tail). Concatenating both (just removing
  // the "/" marker) preserves every token so nothing is lost; the pattern loops below scan the
  // whole token stream and retry at each auxiliary occurrence, so harmless extra tokens from the
  // second alternative don't block a correct match found elsewhere in the stream.
  const clean = withoutStars.replace(/[?!]+$/,"").replace(/\.$/,"").trim();
  const words = clean.replace(/\//g," ").replace(/,/g," , ").split(/\s+/).filter(Boolean);
  return {clean, words};
}
function lw(w, nextRaw){
  const p = norm(w);
  // "'d" is ambiguous between "would" and "had"; "'d better" only makes sense as "had better"
  if(p==="would" && (w||"").toLowerCase().includes("'d") && (nextRaw||"").toLowerCase().replace(/[.,!?;:]/g,"")==="better"){
    return "had";
  }
  return p;
}

function stripTagQuestion(fullEn){
  const m = fullEn.match(/,\s*([A-Za-z']+)\s+(i|you|he|she|it|we|they)\s*\??\s*$/i);
  if(m){
    const commaIdx = fullEn.lastIndexOf(",");
    return {main: fullEn.slice(0, commaIdx).trim(), tag: fullEn.slice(commaIdx+1).trim().replace(/\?$/,"")};
  }
  return {main: fullEn, tag: null};
}

function findIndex(words, pred, start=0){
  for(let i=start;i<words.length;i++) if(pred(lw(words[i]))) return i;
  return -1;
}

function skipSubject(lower, words, j){
  const w = lower[j];
  if(!w) return j;
  if(SUBJ_PRONOUNS.has(w)) return j+1;
  if(/^[A-Z][a-z]+$/.test(words[j]||"") && !BE_FORMS.has(w) && !MODALS.has(w) && !DO_FORMS.has(w)){
    return j+1; // capitalized proper name used as subject
  }
  if(DETERMINERS.has(w) || /^(my|your|his|her|its|our|their)$/.test(w)){
    // determiner/possessive + following head noun (e.g. "the contract", "the contracts")
    let k = j+1;
    if(lower[k] && !BE_FORMS.has(lower[k]) && !MODALS.has(lower[k]) && !DO_FORMS.has(lower[k])
       && lower[k]!=="to" && !isParticiple(words[k]) && !/ing$/.test(lower[k]||"")){
      k++;
    }
    return k;
  }
  // bare plain noun/name as the very first checked word (e.g. "Elina", "contracts"), no determiner
  if(!BE_FORMS.has(w) && !MODALS.has(w) && !DO_FORMS.has(w) && w!=="not" && w!=="going_to" && w!=="going" && w!=="used" && w!=="use" && w!=="about" && w!=="supposed"
     && !isParticiple(words[j]) && !/ing$/.test(w) && w!=="to"){
    return j+1;
  }
  return j;
}

function classify(enOriginal){
  const {main, tag} = stripTagQuestion(enOriginal);
  const {clean, words} = tokenize(main);
  const lower = words.map((w,idx)=>lw(w, words[idx+1]));
  if(words.length===0) return {pattern:"empty", text:""};
  const tagSuffix = tag ? ` (به‌همراه سؤال ضمیمه‌ی «${tag}؟» در پایان)` : "";

  if(lower[0]==="there" && BE_FORMS.has(lower[1])){
    return {pattern:"there-is-are", text:`ساختار: There + is/are/was/were + اسم\nبرای بیان وجود داشتن چیزی به کار می‌رود.${tagSuffix}`};
  }
  if(BE_FORMS.has(lower[0]) && lower[1]==="there"){
    return {pattern:"there-is-are-question", text:`ساختار: Is/Are/Was/Were + there + اسم؟\nشکل سؤالی وجود داشتن چیزی (وارونگی فعل ربطی و there).${tagSuffix}`};
  }

  // WISH (unreal desire) -- checked early since the embedded clause after "wish" has its own
  // (unrelated) tense that would otherwise get classified instead of the wish-construction itself.
  const wishIdx = findIndex(lower, w=>w==="wish");
  if(wishIdx !== -1){
    const after = lower.slice(wishIdx+1, wishIdx+5);
    if(after.includes("had")){
      return {pattern:"wish-past", text:`ساختار: wish + فاعل + had + قسمت سوم فعل\nآرزو برای تغییر چیزی در گذشته که دیگر ممکن نیست.${tagSuffix}`};
    }
    if(after.includes("could")||after.includes("would")){
      return {pattern:"wish-ability", text:`ساختار: wish + فاعل + could/would + فعل ساده\nآرزو برای توانایی یا خواسته‌ای که در حال حاضر ممکن نیست یا بعید است.${tagSuffix}`};
    }
    return {pattern:"wish-present", text:`ساختار: wish + فاعل + گذشته‌ی ساده (were برای همه‌ی فاعل‌ها)\nآرزو برای چیزی در زمان حال که برخلاف واقعیت است.${tagSuffix}`};
  }

  // BE ABOUT TO
  for(let i=0;i<lower.length;i++){
    if(BE_FORMS.has(lower[i])){
      let j = skipSubject(lower, words, i+1);
      while(ADVERB_GAP.has(lower[j])) j++;
      if(lower[j]==="about" && lower[j+1]==="to"){
        return {pattern:"be-about-to", text:`ساختار: be (am/is/are/was/were) + about to + فعل ساده\nکاری که قرار است خیلی زود یا همین الان اتفاق بیفتد.${tagSuffix}`};
      }
    }
  }

  // Sentence-initial "Let"/"Don't" is an unambiguous imperative marker -- checked early so it can't
  // be mis-caught later by irregular-past-tense matching ("let" is also the past tense of "let").
  if(lower[0]==="do" && lower[1]==="not"){
    return {pattern:"imperative-negative", text:`ساختار: Don't/Do not + فعل ساده\nجمله‌ی امری منفی: دستور یا درخواست برای انجام‌ندادن کاری.${tagSuffix}`};
  }
  if(lower[0]==="let's"||(lower[0]==="let"&&lower[1]==="us")){
    return {pattern:"imperative-lets", text:`ساختار: Let's (Let us) + فعل ساده\nپیشنهاد دادن یک کار مشترک.${tagSuffix}`};
  }
  const OBJECT_PRONOUNS = new Set(["me","him","her","us","them","it"]);
  if(lower[0]==="let" && (SUBJ_PRONOUNS.has(lower[1]) || OBJECT_PRONOUNS.has(lower[1]) || /^[A-Z][a-z]+$/.test(words[1]||""))){
    return {pattern:"imperative-let", text:`ساختار: Let + مفعول (me/him/her/us/them) + فعل ساده\nاجازه خواستن یا اجازه دادن برای انجام کاری.${tagSuffix}`};
  }

  const ifIdx = findIndex(lower, w=>w==="if");
  if(ifIdx !== -1){
    const commaIdx = words.indexOf(",", ifIdx);
    const ifClauseWords = commaIdx!==-1 ? lower.slice(ifIdx, commaIdx) : lower.slice(ifIdx, ifIdx+7);
    const mainClauseWords = commaIdx!==-1 ? lower.slice(commaIdx+1) : lower.slice(ifIdx+7);
    const ifHasHad = ifClauseWords.includes("had");
    const mainHasWouldCould = mainClauseWords.some(w=>["would","could","might"].includes(w));
    const mainHasHave = mainClauseWords.includes("have");
    const ifHasPastVerb = ifClauseWords.some(w2=>/ed$/.test(w2)||IRREG_PAST.has(w2)) || ifClauseWords.includes("were") || ifClauseWords.includes("had");
    const mainHasWill = mainClauseWords.some(w=>["will","may","might","can"].includes(w));
    if(ifHasHad && mainHasWouldCould && mainHasHave){
      return {pattern:"conditional-3", text:`ساختار: If + گذشته‌ی بعید (had + قسمت سوم فعل), ... would/could/might + have + قسمت سوم فعل\nشرطی نوع سوم: فرض غیرواقعی درباره‌ی گذشته که هرگز اتفاق نیفتاد.${tagSuffix}`};
    }
    if(ifHasHad && mainHasWouldCould && !mainHasHave){
      return {pattern:"conditional-mixed", text:`ساختار: If + گذشته‌ی بعید (had + قسمت سوم فعل), ... would/could/might + فعل ساده (بدون have)\nشرطی ترکیبی (Mixed Conditional): شرطی نامحقق در گذشته با نتیجه‌ای در زمان حال.${tagSuffix}`};
    }
    if(ifHasPastVerb && mainHasWouldCould && !mainHasHave){
      return {pattern:"conditional-2", text:`ساختار: If + گذشته‌ی ساده, ... would/could/might + فعل ساده\nشرطی نوع دوم: فرض غیرواقعی یا بعید درباره‌ی حال یا آینده.${tagSuffix}`};
    }
    if(mainHasWill){
      return {pattern:"conditional-1", text:`ساختار: If + حال ساده, ... will/may/might/can + فعل ساده\nشرطی نوع اول: شرط محتمل و واقع‌بینانه برای آینده.${tagSuffix}`};
    }
  }
  if(lower[0]==="had" && SUBJ_PRONOUNS.has(lower[1])){
    return {pattern:"conditional-3-inverted", text:`ساختار: Had + فاعل + قسمت سوم فعل (به‌جای If + فاعل + had), ... would/could/might + have + قسمت سوم\nشکل رسمی و واژگون‌شده‌ی شرطی نوع سوم.${tagSuffix}`};
  }

  let passiveResult = null;
  for(let i=0;i<lower.length && !passiveResult;i++){
    const w = lower[i];
    if((w==="have"||w==="has"||w==="had")){
      let j = skipSubject(lower, words, i+1);
      while(ADVERB_GAP.has(lower[j])) j++;
      if(lower[j]==="been" && isParticiple(words[j+1])){
        const tense = w==="had" ? "گذشته‌ی بعید مجهول (Past Perfect Passive)" : "حال کامل مجهول (Present Perfect Passive)";
        passiveResult = {pattern:"passive-perfect", text:`ساختار: have/has/had + been + قسمت سوم فعل\n${tense}: تمرکز روی نتیجه‌ی کاری است که روی مفعول انجام شده، بدون تأکید بر فاعل.${tagSuffix}`};
      }
    }
    if(BE_FORMS.has(w) && w!=="been" && w!=="being" && !passiveResult){
      let j = skipSubject(lower, words, i+1);
      while(ADVERB_GAP.has(lower[j])) j++;
      if(w==="be" && i>0 && MODALS.has(lower[i-1])){
        if(lower[j]==="made" && lower[j+1]==="to"){
          passiveResult = {pattern:"passive-causative-modal", text:`ساختار: مودال + be made to + فعل ساده\nمجهولِ ساختار اجباری همراه با فعل کمکی وجهی.${tagSuffix}`};
        } else if(lower[j]==="being" && isParticiple(words[j+1])){
          passiveResult = {pattern:"passive-modal-continuous", text:`ساختار: مودال + be being + قسمت سوم فعل\nمجهولِ استمراری همراه با فعل کمکی وجهی.${tagSuffix}`};
        } else if(isParticiple(words[j])){
          passiveResult = {pattern:"passive-modal", text:`ساختار: فعل کمکی وجهی + be + قسمت سوم فعل\nمجهول همراه با فعل کمکی وجهی (امکان، ضرورت، توصیه و...).${tagSuffix}`};
        }
      }
      if(!passiveResult && lower[j]==="made" && lower[j+1]==="to"){
        passiveResult = {pattern:"passive-causative", text:`ساختار: be (am/is/are/was/were) + made to + فعل ساده\nمجهولِ ساختار سببی: یعنی کسی دیگر، فرد را مجبور به انجام کاری کرده است.${tagSuffix}`};
      }
      if(!passiveResult && lower[j]==="being" && isParticiple(words[j+1])){
        passiveResult = {pattern:"passive-continuous", text:`ساختار: be (is/are/was/were) + being + قسمت سوم فعل\nمجهولِ استمراری: کاری که در یک بازه‌ی مشخص از زمان روی مفعول در حال انجام است.${tagSuffix}`};
      }
      if(!passiveResult && lower[j]==="supposed" && lower[j+1]==="to"){
        /* "be supposed to" is a semi-modal idiom, not true passive voice -- handled later */
      }
      else if(!passiveResult && lower[j]==="used" && lower[j+1]==="to"){
        /* "be used to" / "get used to" is a semi-modal idiom, not true passive voice -- handled later */
      }
      else if(!passiveResult && isParticiple(words[j])){
        const participleWord = lower[j];
        const hasBy = lower.slice(j+1, j+5).includes("by");
        const needsTo = lower[i-1]==="to" && (lower[i-2]==="needs"||lower[i-2]==="need");
        if(!STATIVE_ADJ.has(participleWord) || hasBy){
          if(needsTo){
            passiveResult = {pattern:"passive-needs-to", text:`ساختار: need/needs + to be + قسمت سوم فعل\nمجهولِ لزوم و ضرورت: بیان اینکه کاری باید روی مفعول انجام بشه.${tagSuffix}`};
          } else {
            passiveResult = {pattern:"passive-simple", text:`ساختار: مفعول + be (is/are/am/was/were) + قسمت سوم فعل${hasBy? " + by + فاعل":""}\nمجهول: تمرکز جمله روی خودِ اتفاق یا مفعول است، نه فاعلِ انجام‌دهنده.${tagSuffix}`};
          }
        }
      }
    }
  }
  if(passiveResult) return passiveResult;

  for(let i=0;i<lower.length;i++){
    const w = lower[i];
    if(["have","has","had","get","gets","got","getting"].includes(w)){
      let j0 = i+1; // raw next token, not subject-skipped -- this loop does its own NP scanning
      // partitive subject like "one of my employees" acts as a single pronoun-like unit before the bare verb
      if((lower[j0]==="one"||lower[j0]==="someone"||lower[j0]==="anyone") && lower[j0+1]==="of"){
        let k = j0+2;
        if(DETERMINERS.has(lower[k])||/^(my|your|his|her|its|our|their)$/.test(lower[k])) k++;
        if(lower[k] && !isBaseVerbGuess(words[k])) k++; // skip the head noun (e.g. "employees")
        j0 = k;
      }
      if(DETERMINERS.has(lower[j0]) || /^(my|your|his|her|its|our|their)$/.test(lower[j0])){
        for(let k=j0; k<Math.min(j0+5, lower.length); k++){
          if(isParticiple(words[k]) && !INTRANSITIVE_ONLY.has(lower[k])){
            const label = ["get","gets","got","getting"].includes(w) ? "get + مفعول + قسمت سوم فعل" : "have/has/had + مفعول + قسمت سوم فعل";
            return {pattern:"causative-something-done", text:`ساختار: ${label}\nساختار سببی: یعنی کار توسط شخص دیگری برای ما انجام می‌شود، نه خودمان.${tagSuffix}`};
          }
          if(BE_FORMS.has(lower[k])||MODALS.has(lower[k])||INTRANSITIVE_ONLY.has(lower[k])) break;
        }
      }
      if(!DETERMINERS.has(lower[j0]) && lower[j0] && lower[j0]!=="to" && !BE_FORMS.has(lower[j0]) && !MODALS.has(lower[j0]) && lower[j0]!=="better" && lower[j0]!=="used" && lower[j0]!=="use"
         && !SUBJ_PRONOUNS.has(lower[j0]) && !isParticiple(words[j0]) && !/ing$/.test(lower[j0]||"")){
        const next = words[j0+1];
        if(["get","gets","got","getting"].includes(w)){
          if(lower[j0+1]==="to" && isBaseVerbGuess(words[j0+2])){
            return {pattern:"causative-someone-to", text:`ساختار: get + شخص + to + فعل ساده\nساختار سببی: واداشتن یا ترتیب دادن اینکه شخص دیگری کاری را انجام دهد.${tagSuffix}`};
          }
        } else {
          if(next && isBaseVerbGuess(next) && !isParticiple(next)){
            return {pattern:"causative-someone-bare", text:`ساختار: have + شخص + فعل ساده (بدون to)\nساختار سببی: خواستن از شخص مشخصی که کاری را انجام دهد.${tagSuffix}`};
          }
        }
      }
    }
    if((w==="made") && i>0 && !BE_FORMS.has(lower[i-1])){
      if(lower[i+1] && isBaseVerbGuess(words[i+1]) && lower[i+1]!=="to"){
        return {pattern:"causative-make", text:`ساختار: make + مفعول + فعل ساده (بدون to)\nوادار کردن یا مجبور کردن قوی کسی به انجام کاری.${tagSuffix}`};
      }
    }
    if((w==="makes"||w==="make") && !BE_FORMS.has(lower[i+1]) && isBaseVerbGuess(words[i+2]) && lower[i+2]!=="to"){
      return {pattern:"causative-make", text:`ساختار: make/makes + مفعول + فعل ساده (بدون to)\nوادار کردن یا مجبور کردن قوی کسی به انجام کاری.${tagSuffix}`};
    }
  }

  for(let i=0;i<lower.length;i++){
    if(lower[i]==="will" && lower[i+1]==="have" && lower[i+2]==="been" && /ing$/.test(lower[i+3]||"")){
      return {pattern:"future-perfect-continuous", text:`ساختار: will have been + فعل+ing\nآینده‌ی کامل استمراری: طول‌مدت کاری تا یک نقطه‌ی مشخص در آینده.${tagSuffix}`};
    }
    if(lower[i]==="will" && lower[i+1]==="have" && isParticiple(words[i+2])){
      return {pattern:"future-perfect", text:`ساختار: will have + قسمت سوم فعل\nآینده‌ی کامل: کاری که تا یک نقطه‌ی مشخص در آینده کامل خواهد شد.${tagSuffix}`};
    }
    if(lower[i]==="have"||lower[i]==="has"||lower[i]==="had"){
      const isPast = lower[i]==="had";
      let j = skipSubject(lower, words, i+1);
      while(ADVERB_GAP.has(lower[j])) j++;
      if(lower[j]==="been" && /ing$/.test(lower[j+1]||"")){
        return {pattern: isPast?"past-perfect-continuous":"present-perfect-continuous",
          text:`ساختار: ${isPast?"had been":"have/has been"} + فعل+ing\n${isPast?"گذشته‌ی بعید استمراری":"حال کامل استمراری"}: تأکید بر طول‌مدت یک کار تا یک نقطه‌ی مشخص در زمان.${tagSuffix}`};
      }
      if(isParticiple(words[j])){
        const tense = isPast ? "گذشته‌ی بعید (Past Perfect)" : "حال کامل (Present Perfect)";
        return {pattern: isPast?"past-perfect":"present-perfect", text:`ساختار: ${isPast?"had":"have/has"} + قسمت سوم فعل\n${tense}.${tagSuffix}`};
      }
    }
  }

  for(let i=0;i<lower.length;i++){
    if(lower[i]==="will" && lower[i+1]==="be" && /ing$/.test(lower[i+2]||"")){
      return {pattern:"future-continuous", text:`ساختار: will be + فعل+ing\nآینده‌ی استمراری: کاری که در یک لحظه‌ی مشخص در آینده در حال انجام خواهد بود.${tagSuffix}`};
    }
    if(BE_FORMS.has(lower[i]) && lower[i]!=="be" && lower[i]!=="been" && lower[i]!=="being"){
      let j = skipSubject(lower, words, i+1);
      while(ADVERB_GAP.has(lower[j])) j++;
      if((lower[j]==="going_to" || (lower[j]==="going" && lower[j+1]==="to"))){
        /* "going to" is the be-going-to future construction, not present/past continuous of "go" -- handled below */
      } else if(lower[j]==="getting" && lower[j+1]==="used" && lower[j+2]==="to"){
        /* "getting used to" is the get-used-to idiom, not present continuous of "get" -- handled later */
      } else if(/ing$/.test(lower[j]||"")){
        const isPast = lower[i]==="was"||lower[i]==="were";
        return {pattern: isPast?"past-continuous":"present-continuous", text:`ساختار: ${isPast?"was/were":"am/is/are"} + فعل+ing\n${isPast?"گذشته‌ی استمراری":"حال استمراری"}.${tagSuffix}`};
      }
    }
  }

  for(let i=0;i<lower.length;i++){
    if(BE_FORMS.has(lower[i])){
      let j = skipSubject(lower, words, i+1);
      while(ADVERB_GAP.has(lower[j])) j++;
      if((lower[j]==="going_to" || (lower[j]==="going" && lower[j+1]==="to"))){
        return {pattern:"be-going-to", text:`ساختار: am/is/are + going to + فعل ساده\nقصد یا برنامه‌ی از پیش تصمیم‌گرفته‌شده برای آینده. (gonna شکل محاوره‌ای going to است.)${tagSuffix}`};
      }
    }
  }
  for(let i=0;i<lower.length;i++){
    if(lower[i]==="will"){
      return {pattern:"future-will", text:`ساختار: will (+not) + فعل ساده\nآینده‌ی ساده با will: تصمیم لحظه‌ای، وعده، یا پیش‌بینی.${tagSuffix}`};
    }
  }

  const COMPLEMENT_VERBS = new Set(["like","likes","liked","love","loves","loved","enjoy","enjoys",
  "enjoyed","hate","hates","hated","dislike","dislikes","prefer","prefers","preferred","want","wants",
  "wanted","decide","decides","decided","plan","plans","planned","need","needs","needed","hope","hopes","hoped"]);
  for(let i=0;i<lower.length;i++){
    if(COMPLEMENT_VERBS.has(lower[i])){
      let k = i+1;
      const negated = lower[k]==="not";
      if(negated) k++;
      if(lower[k]==="to" && isBaseVerbGuess(words[k+1])){
        return {pattern:"infinitive-complement", text:`ساختار: ${words[i]}${negated?" not":""} + to + فعل ساده (مصدر با to)\nفعلِ اصلی + مصدر با to به‌عنوان مکمل.${tagSuffix}`};
      }
      if(/ing$/.test(lower[k]||"")){
        return {pattern:"gerund-complement", text:`ساختار: ${words[i]}${negated?" not":""} + فعل+ing (وجه مصدری/gerund)\nفعلِ اصلی + فعل‌ing به‌عنوان مکمل.${tagSuffix}`};
      }
    }
  }

  if(lower.includes("rather")){
    return {pattern:"would-rather", text:`ساختار: would rather ('d rather) + فعل ساده (بدون to)\nترجیح دادن یک کار به کار دیگر.${tagSuffix}`};
  }
  for(let i=0;i<lower.length;i++){
    if(lower[i]==="had" && lower[i+1]==="better"){
      return {pattern:"had-better", text:`ساختار: had better ('d better) + فعل ساده (بدون to)\nتوصیه‌ی قوی‌تر و فوری‌تر از should؛ شکل منفی: had better not.${tagSuffix}`};
    }
  }
  for(let i=0;i<lower.length;i++){
    if(BE_FORMS.has(lower[i])){
      const j = skipSubject(lower, words, i+1);
      if(lower[j]==="supposed" && lower[j+1]==="to"){
        return {pattern:"be-supposed-to", text:`ساختار: be (am/is/are/was/were) + supposed to + فعل ساده\nبیان انتظار یا برنامه‌ریزی‌شده‌بودنِ کاری طبق قرار یا قانون.${tagSuffix}`};
      }
    }
  }
  let usedToIdx = -1;
  for(let i=0;i<lower.length;i++){
    if((lower[i]==="used"||lower[i]==="use") && lower[i+1]==="to"){ usedToIdx=i; break; }
  }
  if(usedToIdx!==-1){
    let beforeIdx = usedToIdx-1;
    // walk backward past a fronted subject (question form) and/or "not" (negation) to find the real preceding aux
    while(beforeIdx>=0 && (SUBJ_PRONOUNS.has(lower[beforeIdx]) || lower[beforeIdx]==="not")) beforeIdx--;
    const before = lower[beforeIdx];
    if(BE_FORMS.has(before)){
      return {pattern:"be-used-to", text:`ساختار: be (am/is/are/was/were) + used to + اسم یا فعل+ing\nعادت داشتن به چیزی در حال حاضر.${tagSuffix}`};
    }
    if(["get","gets","got","getting"].includes(before)){
      return {pattern:"get-used-to", text:`ساختار: get/gets/got/getting + used to + اسم یا فعل+ing\nعادت کردن تدریجی به چیزی.${tagSuffix}`};
    }
    return {pattern:"used-to", text:`ساختار: used to + فعل ساده\nعادت یا وضعیتی در گذشته که دیگر ادامه ندارد.${tagSuffix}`};
  }
  for(let i=0;i<lower.length;i++){
    if((lower[i]==="have"||lower[i]==="has"||lower[i]==="had")){
      const j = skipSubject(lower, words, i+1);
      if(lower[j]==="to"){
        return {pattern:"have-to", text:`ساختار: have/has/had to + فعل ساده\nبیان اجبار یا ضرورتی که از شرایط بیرونی می‌آید.${tagSuffix}`};
      }
    }
    if(lower[i]==="do"&&SUBJ_PRONOUNS.has(lower[i+1])&&lower[i+2]==="have"&&lower[i+3]==="to"){
      return {pattern:"have-to", text:`ساختار: do/does/did + فاعل + have to + فعل ساده\nپرسش یا منفی‌سازیِ have to با کمک‌فعل do.${tagSuffix}`};
    }
  }
  const ableIdx = findIndex(lower, w=>w==="able");
  if(ableIdx!==-1 && lower[ableIdx+1]==="to"){
    return {pattern:"be-able-to", text:`ساختار: be (am/is/are/was/were) + able to + فعل ساده\nبیان توانایی در انجام کاری.${tagSuffix}`};
  }
  const modalIdx = findIndex(lower, w=>MODALS.has(w));
  if(modalIdx!==-1){
    return {pattern:"modal", text:`ساختار: فاعل + ${words[modalIdx]} (+not) + فعل ساده\nفعل کمکی وجهی برای بیان توانایی، اجازه، احتمال، ضرورت یا توصیه.${tagSuffix}`};
  }

  if(lower.some((w,idx)=>/er$/.test(w)&&w.length>3&&lower[idx+1]==="and"&&lower[idx+2]===w)){
    return {pattern:"comparative-increasing", text:`ساختار: صفت+er + and + همان صفت+er\nمقایسه‌ی تفضیلی فزاینده: نشان‌دادن افزایش یا تغییر تدریجی یک ویژگی.${tagSuffix}`};
  }
  if(lower.some(w=>/er$/.test(w)&&w.length>3&&!["never","other","either","together"].includes(w)) && lower.includes("than")){
    return {pattern:"comparative", text:`ساختار: صفت+er + than\nمقایسه‌ی تفضیلی بین دو چیز.${tagSuffix}`};
  }
  if(lower.includes("more") && lower.includes("than")){
    return {pattern:"comparative", text:`ساختار: more + صفت + than\nمقایسه‌ی تفضیلی بین دو چیز.${tagSuffix}`};
  }
  if(lower.includes("less") && lower.includes("than")){
    return {pattern:"comparative", text:`ساختار: less + صفت + than\nمقایسه‌ی تفضیلی (کمتر) بین دو چیز.${tagSuffix}`};
  }
  if(lower.filter(w=>w==="as").length>=2){
    return {pattern:"comparative-equal", text:`ساختار: as + صفت + as\nمقایسه‌ی برابر بین دو چیز.${tagSuffix}`};
  }
  const IRREG_SUPERLATIVE = new Set(["best","worst","least","furthest","farthest"]);
  const supIrregIdx = lower.findIndex((w,idx)=>IRREG_SUPERLATIVE.has(w)&&lower[idx-1]==="the");
  if(supIrregIdx!==-1){
    return {pattern:"superlative", text:`ساختار: the + صفت عالی بی‌قاعده (best/worst/least)\nصفت عالی: برترین یا بدترین حالت در مقایسه با همه.${tagSuffix}`};
  }
  const supIdx = lower.findIndex((w,idx)=>/est$/.test(w)&&lower[idx-1]==="the"&&w.length>4);
  if(supIdx!==-1){
    return {pattern:"superlative", text:`ساختار: the + صفت+est\nصفت عالی: برترین حالت در مقایسه با همه.${tagSuffix}`};
  }
  if(lower.includes("most") && lower[lower.indexOf("most")-1]==="the"){
    return {pattern:"superlative", text:`ساختار: the most + صفت\nصفت عالی: برترین حالت در مقایسه با همه.${tagSuffix}`};
  }

  const IMPERATIVE_VERBS = new Set(["sign","tell","say","open","close","start","go","stop",
  "wait","come","sit","stand","look","listen","read","write","call","ask","answer","remember",
  "forget","try","keep","turn","put","take","bring","send","show","help","pay","buy","sell",
  "drive","walk","run","eat","drink","sleep","wake","get","give","sing","dance","play","watch",
  "learn","study","work","wash","clean","cook","park","add","hold","check","follow","enjoy",
  "relax","hurry","apologize","excuse","leave","meet","visit","join","move","push","pull","throw",
  "catch","build","fix","repair","finish","begin","continue","stay","return","share","explain",
  "describe","imagine","consider","decide","choose","accept","refuse","agree","promise"]);
  if(IMPERATIVE_VERBS.has(lower[0])){
    return {pattern:"imperative", text:`ساختار: فعل ساده در ابتدای جمله (بدون فاعل)\nجمله‌ی امری: دستور، درخواست یا توصیه‌ی مستقیم.${tagSuffix}`};
  }

  // "to be" checks run BEFORE the generic simple-tense fallbacks below: a bare subject pronoun
  // (e.g. "I") at the start does NOT mean simple present/past if the sentence's real main verb is
  // actually a form of "be" (e.g. "I am not bad.", "I wasn't with your secretary.") -- letting the
  // generic simple-tense check fire first would silently ignore the be-verb and mislabel the tense.
  if(BE_FORMS.has(lower[0])){
    return {pattern:"to-be-question", text:`ساختار: فعل ربطی (be) در ابتدای جمله + فاعل + تتمه\nساختار سؤالی بله/خیر با فعل ربطی to be.${tagSuffix}`};
  }
  // wh-question is checked only when the wh-word is NOT paired with do-support (handled below) --
  // e.g. "How often do you sign...?" should surface as do-support simple present, not a bare wh-question label.
  if(WH_WORDS.has(lower[0]) && !lower.slice(1,4).some(w=>DO_FORMS.has(w))){
    return {pattern:"wh-question", text:`ساختار: کلمه‌ی پرسشی (${words[0]}) + فعل کمکی/ربطی + فاعل + تتمه\nسؤال با کلمه‌ی پرسشی.${tagSuffix}`};
  }
  for(let i=0;i<lower.length;i++){
    if(BE_FORMS.has(lower[i])){
      return {pattern:"to-be-statement", text:`ساختار: فاعل + فعل ربطی (${words[i]}) + متمم/مکمل\nجمله با فعل ربطی to be.${tagSuffix}`};
    }
  }

  const doIdx = findIndex(lower, w=>DO_FORMS.has(w));
  if(doIdx!==-1){
    const isPast = lower[doIdx]==="did";
    return {pattern: isPast?"simple-past":"simple-present", text:`ساختار: ${words[doIdx]} + فاعل + فعل ساده\n${isPast?"گذشته‌ی ساده":"حال ساده"} (با کمک‌فعل do/does/did در پرسش یا منفی).${tagSuffix}`};
  }
  for(let i=0;i<lower.length;i++){
    if((/ed$/.test(lower[i]) || IRREG_PAST.has(lower[i])) && !BE_FORMS.has(lower[i-1]) && !["have","has","had"].includes(lower[i-1])){
      return {pattern:"simple-past-plain", text:`ساختار: فاعل + فعل با ed یا شکل بی‌قاعده‌ی گذشته\nگذشته‌ی ساده: کاری که در گذشته تمام شده است.${tagSuffix}`};
    }
  }
  if(words.length>=2 && SUBJ_PRONOUNS.has(lower[0])){
    return {pattern:"simple-present-plain", text:`ساختار: فاعل + فعل ساده (${["he","she","it"].includes(lower[0])?"با s":"بدون s"})\nحال ساده: عادت یا حقیقت کلی.${tagSuffix}`};
  }



  return {pattern:"fallback", text:`الگوی این جمله در این نسخه نیاز به بررسی دقیق‌تر دارد.${tagSuffix}`};
}

/* buildStructure(en) is called by renderCard() and must keep returning a plain string,
   exactly like the function it replaces -- classify() below returns a richer {pattern, text}
   object (pattern is used only by the offline test/report tooling), so this thin wrapper
   preserves the original call contract used throughout renderCard(). */
function buildStructure(en){
  return classify(en).text;
}

function pickExample(cat, idx){
  if(!cat.items || cat.items.length<2) return null;
  let j = (idx+1) % cat.items.length;
  if(j===idx) j = (idx+2) % cat.items.length;
  return cat.items[j];
}

export { extractVocab, buildStructure, pickExample };
