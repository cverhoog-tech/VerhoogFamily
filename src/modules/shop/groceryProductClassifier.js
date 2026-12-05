'use strict';
// ============================================================
// GROCERY PRODUCT CLASSIFIER v1.4.0
// v1.4.0 adds a store-section keyword table (snacks, ontbijt, verzorging, ...)
// so the shopping list can group products per aisle.
// Classification uses FamilyAppProductLexicon first, then broad category
// fallbacks. UI/icon presentation stays outside this module.
// Unknown products intentionally carry no legacy emoji; the utility resolver
// supplies the canonical product/category fallback icon.
// ============================================================
(function(){
  var VERSION='1.4.0';
  function normalize(value){
    var lex=window.FamilyAppProductLexicon;
    if(lex&&typeof lex.normalize==='function')return lex.normalize(value);
    return String(value||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9\s-]/g,' ').replace(/\s+/g,' ').trim();
  }
  function result(category,icon,qty,confidence,matched){return{category:category,icon:icon,qty:qty,confidence:confidence,matched:matched||null};}

  // Store-section keywords, checked after the lexicon. Order matters: specific
  // families first (tomatenpuree -> Voorraad, melkchocolade -> Snacks, appelsap -> Dranken).
  var SECTION_RULES=[
    ['Diepvries','1 st',/diepvries|\bijs(je|jes)?\b|ijsblok|bevroren|frikandel|kroket|bitterbal|\bfriet|\bpatat|loempia|kibbeling|vissticks/],
    ['Ontbijt','1 st',/hagelslag|pindakaas|\bjam\b|muesli|cornflakes|ontbijt|havermout|granola|\bhoning|appelstroop|chocopasta|chocoladepasta|nutella|beschuit|vlokken|speculoos pasta/],
    ['Voorraad','1 st',/puree|saus\b|sauzen|soep|bouillon|\bblik|azijn|ketchup|mayo|mosterd|\bpesto|curry|linzen|kikkererwt|noedel|couscous|\bbloem\b|\bmeel\b|suiker|\bzout\b|\bpeper\b|kruiden|specerij|bakpoeder|\bgist\b|olie\b|\bpasta\b|spaghetti|macaroni|penne|lasagne|rijst|quinoa|bonen in|wraps?\b|taco|tortilla chips|olijf|olijven|augurk|zilveruitjes|kokosmelk|kokosroom|vissaus|sojasaus|ketjap|sambal|currypasta|oestersaus/],
    ['Snacks','1 zak',/chips|\bkoek|koeken|koekje|chocola|\bsnoep|\bdrop\b|dropjes|nootjes|\bnoten\b|cashew|pinda|borrel|popcorn|toffee|\breep|winegum|snickers|twix|\bmars\b|\bm&m|stroopwafel|ontbijtkoek|biscuit|liga|sultana|zoutjes|tuc\b|pretzel/],
    ['Vega','1 st',/\btofu|tempeh|vegetarisch|\bvega\b|veganistisch|falafel|seitan|quorn|plantaardig|vegaburger|vegaschijf/],
    ['Vis','1 st',/tonijn|garnaal|garnalen|kabeljauw|haring|makreel|pangasius|mossel|zalm|forel|kibbeling|surimi|ansjovis|sardine|\bvis\b|visfilet/],
    ['Vlees','500 g',/\bkip|kalkoen|rundvlees|\brund|varken|\bworst|rookworst|\bham\b|\bspek|bacon|salami|schnitzel|biefstuk|shoarma|filet americain|gehakt|\blams|\bvlees|slavink|hamburger|braadworst|chorizo|cervelaat|rosbief|kotelet|speklap/],
    ['Zuivel','1 st',/kwark|\bvla\b|slagroom|kookroom|\broom\b|melk|yoghurt|\bkaas|mozzarella|feta|parmezaan|parmigiano|mascarpone|ricotta|\bei\b|eieren|\bboter|margarine|creme fraiche|toetje|skyr|kefir/],
    ['Dranken','1 l',/sap\b|\bbier|\bwijn|frisdrank|limonade|siroop|\bspa\b|ice ?tea|energy|\bcola|\bfanta|sprite|tonic|\bwater\b|\bkoffie|\bthee|cappuccino|chocomel|fristi|\bcider|prosecco|whisky|wodka|\brum\b/],
    ['Brood','1 st',/croissant|stokbrood|\bbol\b|bolletje|broodje|pistolet|\bwrap|bagel|krentenbol|crackers?|knackebrod|ciabatta|focaccia|pita|\bbrood|tijgerbrood|volkoren/],
    ['Fruit','500 g',/banaan|bananen|\bpeer\b|peren|sinaasappel|mandarijn|druif|druiven|aardbei|framboz|framboos|bessen|\bkiwi|mango|ananas|citroen|limoen|meloen|avocado|perzik|nectarine|\bpruim|kersen|\bappel|granaatappel|passievrucht|\bvijg|dadel|blauwe bes|\bfruit/],
    ['Groente','500 g',/tomaat|tomaten|wortel|broccoli|bloemkool|spinazie|courgette|aubergine|\bprei|knoflook|champignon|paddenstoel|sperzieboon|sperziebonen|spruit|andijvie|rucola|\bkool\b|witlof|\bbiet|radijs|selderij|gember|peterselie|basilicum|koriander|bieslook|\bmais\b|doperwt|komkommer|paprika|\bui\b|uien|sjalot|lente-?ui|aardappel|\bsla\b|ijsberg|pompoen|pastinaak|venkel|asperge|\bpeen|groente/],
    ['Huishouden','1 st',/afwas|vaatwas|wasmiddel|wasverzachter|schoonmaak|allesreiniger|reiniger|toiletpapier|wc-?papier|wc ?blok|keukenrol|keukenpapier|vuilniszak|afvalzak|aluminiumfolie|vershoudfolie|bakpapier|\bspons|chloor|ontkalker|tissues|zakdoek|servet|kaars|lucifer|aansteker|wasknijper/],
    ['Verzorging','1 st',/tandpasta|tandenborstel|flosdraad|mondwater|\bdeo|douche|\bzeep|shampoo|conditioner|scheer|maandverband|tampon|inlegkruis|watten|zonnebrand|pleister|paracetamol|ibuprofen|bodylotion|handcreme|\bgel\b|haarlak|make-?up|mascara|nagellak|lippenbalsem|vitamine/],
    ['Baby','1 st',/luier|babyvoeding|billendoek|flesvoeding|\bspeen|babydoek|zuigfles|potje baby/],
    ['Huisdieren','1 st',/katten|kattenvoer|kattenbak|kattengrit|hondenvoer|honden|brokjes|\bhond\b|\bkat\b|huisdier|vogelzaad|knaagdier|visvoer|kauwbot/]
  ];
  function sectionMatch(text){for(var i=0;i<SECTION_RULES.length;i++){if(SECTION_RULES[i][2].test(text))return SECTION_RULES[i];}return null;}
  function classify(name){
    var lex=window.FamilyAppProductLexicon;
    var hit=lex&&typeof lex.match==='function'?lex.match(name):null;
    if(hit)return result(hit.category,hit.legacyIcon,hit.qty,hit.confidence,'lexicon');

    var text=normalize(name);
    if(!text)return result('Overig',null,'1 st',0,null);
    var section=sectionMatch(text);
    if(section)return result(section[0],null,section[1],.5,'section-keywords');

    if(/\b(?:groente|salade|verspakket)\b/.test(text))return result('Groente','🌱','500 g',.35,'vegetable-family');
    if(/\b(?:fruit|vruchten)\b/.test(text))return result('Fruit','🍎','500 g',.35,'fruit-family');
    if(/\b(?:vlees|slager|burger)\b/.test(text))return result('Vlees','🥩','500 g',.35,'meat-family');
    if(/\b(?:vis|seafood)\b/.test(text))return result('Vis','🐟','500 g',.35,'fish-family');
    if(/\b(?:brood|bakker)\b/.test(text))return result('Brood','🍞','1 st',.35,'bread-family');
    if(/\b(?:zuivel|kaas|melkproduct)\b/.test(text))return result('Zuivel','🥛','1 st',.35,'dairy-family');
    if(/\b(?:sap|water|fris|drank)\b/.test(text))return result('Dranken','🥤','1 l',.35,'drink-family');
    if(/\b(?:olie|saus|poeder|meel|rijst|pasta|granen|kruiden|noten)\b/.test(text))return result('Voorraad',null,'500 g',.35,'pantry-family');
    if(/\b(?:schoonmaak|wasmiddel|afwas|papier|vuilnis)\b/.test(text))return result('Huishouden','🧴','1 st',.35,'household-family');
    if(/\b(?:shampoo|zeep|tand|deodorant|verzorging)\b/.test(text))return result('Verzorging','🧴','1 st',.35,'care-family');
    if(/\b(?:baby|luier)\b/.test(text))return result('Baby','👶','1 st',.35,'baby-family');
    if(/\b(?:hond|kat|huisdier)\b/.test(text))return result('Huisdieren','🐾','1 st',.35,'pet-family');
    if(/\b(?:usb|bluetooth|wifi|hdmi|elektrisch|electronisch|elektronisch|computer|telefoon)\b/.test(text))return result('Elektronica',null,'1 st',.3,'electronics-family');
    if(/\b(?:reis|vakantie|airport|luchthaven|station|hotel|ticket)\b/.test(text))return result('Reizen','🧳','1 st',.3,'travel-family');
    if(/\b(?:meubel|woon|interieur)\b/.test(text))return result('Wonen','🛋️','1 st',.3,'home-family');
    return result('Overig',null,'1 st',0,null);
  }
  function categories(){return['Zuivel','Brood','Ontbijt','Groente','Fruit','Vlees','Vis','Vega','Voorraad','Dranken','Snacks','Diepvries','Huishouden','Verzorging','Baby','Huisdieren','Elektronica','Wonen','Reizen','Overig'];}
  window.GroceryProductClassifier={version:VERSION,classify:classify,categories:categories,normalize:normalize};
})();
