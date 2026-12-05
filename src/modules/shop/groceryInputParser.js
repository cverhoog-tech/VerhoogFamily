'use strict';
// ============================================================
// GROCERY INPUT PARSER v1.1.0
// Single responsibility: split raw free-text grocery input into
// { productName, amount, unit, explicitAmount, explicitUnit }.
// Does NOT know about categories/icons \u2014 that is groceryProductClassifier.js.
// An explicitly typed amount/unit always takes priority over any default
// the classifier would otherwise suggest; callers must respect the
// explicitAmount/explicitUnit flags rather than overwriting them.
// ============================================================
(function(){
  var VERSION = '1.1.0';

  // Canonical unit set: the original spec (mg, g, kg, ml, l, st, pak, zak, fles,
  // rol, bak) plus buyable packaging from recipes (blik, pot, bos).
  var UNIT_ALIASES = {
    mg: 'mg', milligram: 'mg', milligrams: 'mg', milligrammen: 'mg',
    g: 'g', gr: 'g', gram: 'g', grammen: 'g',
    kg: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilogrammen: 'kg',
    ml: 'ml', milliliter: 'ml', milliliters: 'ml',
    l: 'l', ltr: 'l', liter: 'l', liters: 'l',
    st: 'st', stuk: 'st', stuks: 'st',
    pak: 'pak', pakje: 'pak', pakjes: 'pak', pakken: 'pak',
    zak: 'zak', zakje: 'zak', zakjes: 'zak', zakken: 'zak',
    fles: 'fles', flesje: 'fles', flesjes: 'fles', flessen: 'fles',
    rol: 'rol', rollen: 'rol',
    bak: 'bak', bakje: 'bak', bakjes: 'bak', bakken: 'bak',
    blik: 'blik', blikje: 'blik', blikjes: 'blik', blikken: 'blik',
    pot: 'pot', potje: 'pot', potjes: 'pot', potten: 'pot',
    bos: 'bos', bosje: 'bos', bosjes: 'bos', bossen: 'bos'
  };

  var PACKAGING = { st: 1, pak: 1, zak: 1, fles: 1, rol: 1, bak: 1, blik: 1, pot: 1, bos: 1 };
  var CANONICAL_UNITS = ['mg', 'g', 'kg', 'ml', 'l', 'st', 'pak', 'zak', 'fles', 'rol', 'bak', 'blik', 'pot', 'bos'];

  // v1.1.0: kitchen measures from recipes are not something you buy. "2 el
  // vissaus" must become "vissaus" on the list, without "2 el".
  var KITCHEN_MEASURES = {
    el: 1, 'el.': 1, eetlepel: 1, eetlepels: 1, eetl: 1,
    tl: 1, 'tl.': 1, theelepel: 1, theelepels: 1, theel: 1,
    dl: 1, cl: 1, deciliter: 1, centiliter: 1,
    snuf: 1, snufje: 1, snufjes: 1, mespunt: 1, mespuntje: 1, mespuntjes: 1,
    scheut: 1, scheutje: 1, scheutjes: 1, druppel: 1, druppels: 1, drupje: 1,
    handje: 1, handjes: 1, handvol: 1, kopje: 1, kopjes: 1, kop: 1, mok: 1,
    teen: 1, teentje: 1, teentjes: 1, tenen: 1, takje: 1, takjes: 1, blaadje: 1, blaadjes: 1,
    plak: 1, plakje: 1, plakjes: 1, plakken: 1, schijf: 1, schijfje: 1, schijfjes: 1,
    stengel: 1, stengels: 1, stukje: 1, stukjes: 1, beetje: 1, cup: 1, cups: 1, tbsp: 1, tsp: 1
  };
  var FRACTIONS = { '\u00bd': 0.5, '\u00bc': 0.25, '\u00be': 0.75, '\u2153': 1 / 3, '\u2154': 2 / 3, '\u215b': 0.125 };
  var WORD_AMOUNTS = { een: 1, '\u00e9\u00e9n': 1, half: 0.5, halve: 0.5, twee: 2, drie: 3, vier: 4 };
  var NOTE_RE = /\b(naar smaak|optioneel|eventueel|om te garneren|ter garnering|voor erbij|om te bakken|om in te bakken)\b/gi;

  function normalizeUnit(token){
    if(!token) return null;
    var key = String(token).toLowerCase();
    return UNIT_ALIASES[key] || null;
  }
  function isKitchenMeasure(token){ return !!(token && KITCHEN_MEASURES[String(token).toLowerCase()]); }

  // Recipe noise: "(fijngehakt)", ", in blokjes", "naar smaak", "ca.", "\u00b1".
  function stripNotes(text){
    return text.replace(/\([^)]*\)/g, ' ').replace(/,\s.*$/, '').replace(NOTE_RE, ' ')
      .replace(/^(?:ca\.?|circa|ongeveer|\u00b1|~)\s*/i, '').replace(/\s+/g, ' ').trim();
  }

  // Reads a leading amount: "2", "1,5", "1/2", "1 1/2", "2-3", "\u00bd", "1\u00bd", "een".
  function readAmount(text){
    var m = text.match(/^(\d+)\s+(\d+)\/(\d+)(?=\s|$)/);
    if(m) return { amount: Number(m[1]) + Number(m[2]) / Number(m[3]), rest: text.slice(m[0].length) };
    m = text.match(/^(\d+)\/(\d+)/);
    if(m) return { amount: Number(m[1]) / Number(m[2]), rest: text.slice(m[0].length) };
    m = text.match(/^(\d+)?([\u00bd\u00bc\u00be\u2153\u2154\u215b])/);
    if(m) return { amount: (m[1] ? Number(m[1]) : 0) + FRACTIONS[m[2]], rest: text.slice(m[0].length) };
    m = text.match(/^(\d+(?:[.,]\d+)?)(?:\s*(?:-|tot|\u2013)\s*\d+(?:[.,]\d+)?)?/);
    if(m) return { amount: parseFloat(m[1].replace(',', '.')), rest: text.slice(m[0].length) };
    m = text.match(/^(een|\u00e9\u00e9n|half|halve|twee|drie|vier)\s+/i);
    if(m) return { amount: WORD_AMOUNTS[m[1].toLowerCase()], rest: text.slice(m[0].length), word: true };
    return null;
  }

  // Accepts "2 kg aardappelen", "500g gehakt", "1,5 liter melk", "250 ml room",
  // "6 eieren", "3 flessen cola", plain "melk", and recipe lines such as
  // "2 el vissaus", "\u00bd tl komijn", "snufje zout", "2 teentjes knoflook",
  // "1 blik kokosmelk", "geraspte kaas, naar smaak".
  function parse(raw){
    var original = String(raw == null ? '' : raw).trim();
    if(!original){
      return { productName: '', amount: null, unit: null, explicitAmount: false, explicitUnit: false };
    }
    var text = stripNotes(original) || original;
    var read = readAmount(text);
    var rest = read ? read.rest.trim() : text;
    var tokenMatch = rest.match(/^([a-zA-Z\u00c0-\u00ff]+\.?)\s*(.*)$/);
    var unitToken = tokenMatch ? tokenMatch[1] : '';
    var after = tokenMatch ? tokenMatch[2].trim() : '';

    // "2 el vissaus" / "snufje zout": the measure is dropped entirely.
    if(unitToken && isKitchenMeasure(unitToken) && after){
      var cleaned = after.replace(/^(?:van\s+de|van|aan)\s+/i, '').trim() || after;
      return { productName: cleaned, amount: null, unit: null, explicitAmount: false, explicitUnit: false };
    }
    if(!read){
      return { productName: text, amount: null, unit: null, explicitAmount: false, explicitUnit: false };
    }
    var amount = read.amount;
    var canonicalUnit = normalizeUnit(unitToken.replace(/\.$/, ''));
    if(canonicalUnit){
      var productName = after || unitToken;
      // You can't buy half a can or bunch: packaging amounts round up to whole units.
      if(PACKAGING[canonicalUnit]) amount = Math.max(1, Math.ceil(amount - 1e-9));
      return { productName: productName, amount: amount, unit: canonicalUnit, explicitAmount: true, explicitUnit: true };
    }
    // "een ui" / "half bosje" without a unit: keep the word amount, product is the rest.
    // The token after the number isn't a unit, so it starts the product name ("6 eieren").
    var productNameNoUnit = rest.trim() || text;
    return { productName: productNameNoUnit, amount: amount, unit: null, explicitAmount: true, explicitUnit: false };
  }

  window.GroceryInputParser = {
    version: VERSION,
    canonicalUnits: CANONICAL_UNITS.slice(),
    normalizeUnit: normalizeUnit,
    parse: parse
  };
})();
