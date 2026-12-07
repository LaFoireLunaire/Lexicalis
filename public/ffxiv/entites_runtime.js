/* Résolution commune à l'interface et aux tests Node. Aucune température aléatoire. */
(function(root){
  const norm=s=>String(s).toLowerCase().replace(/ß/g,'ss').replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[’‘]/g,"'").replace(/[‑–—]/g,'-').normalize('NFKD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ');

  function spellingDistance(word, candidate) {
    let beforePrevious = new Uint16Array(candidate.length + 1);
    let previous = Uint16Array.from({ length: candidate.length + 1 }, (_, column) => column);
    let current = new Uint16Array(candidate.length + 1);

    for (let row = 1; row <= word.length; row++) {
      current[0] = row;
      for (let column = 1; column <= candidate.length; column++) {
        const substitution = Number(word[row - 1] !== candidate[column - 1]);
        current[column] = Math.min(previous[column] + 1, current[column - 1] + 1, previous[column - 1] + substitution);
        if (row > 1 && column > 1 && word[row - 1] === candidate[column - 2] && word[row - 2] === candidate[column - 1]) {
          current[column] = Math.min(current[column], beforePrevious[column - 2] + 1);
        }
      }
      const reusable = beforePrevious;
      beforePrevious = previous;
      previous = current;
      current = reusable;
    }
    return previous[candidate.length];
  }

  function createResolver(entities,appellations,redirects={},archivedAppellations=[]){
    const byId=new Map(entities.map((e,i)=>[e.id,{...e,index:i}]));
    const aliases=new Map(appellations.map(a=>[a.normalise,a]));
    const archivedAliases=new Map(archivedAppellations.map(a=>[a.normalise,a]));
    function entityId(id){const visited=new Set();while(Object.hasOwn(redirects,id)){if(visited.has(id))throw Error('Cycle de redirections');visited.add(id);id=redirects[id]}return byId.has(id)?id:undefined}
    function resolve(text, selectedId, restoring = false, allowedIds = null) {
      const key=norm(text),record=(restoring ? archivedAliases.get(key) : undefined)??aliases.get(key);
      if(!record)return {statut:'absent',saisie:text};
      if(selectedId!==undefined)selectedId=entityId(selectedId)??selectedId;
      if(selectedId!==undefined&&!record.entites.includes(selectedId))throw Error('Sens incompatible avec l’appellation');
      const senses = allowedIds ? record.entites.filter(id => allowedIds.has(id)) : record.entites;
      if (!senses.length || (selectedId !== undefined && !senses.includes(selectedId))) {
        return { statut: 'hors_extension', saisie: text };
      }
      if(senses.length>1&&selectedId===undefined)return {statut:'ambigu',saisie:text,candidats:senses.map(id=>({id,libelle_fr:byId.get(id).libelle_fr,type:byId.get(id).type}))};
      const id=selectedId??senses[0],entity=byId.get(id);
      const articleForm = entity.formes_reference_fr?.some(label => norm(label) === key) ?? false;
      return {statut:'resolu',saisie:text,entite_id:id,index:entity.index,libelle_fr:entity.libelle_fr,
        est_reference_fr:entity.libelle_fr_confirme!==false&&(key===norm(entity.libelle_fr)||articleForm),
        variante_article:articleForm,appellation_id:record.id};
    }

    function suggest(text, allowedIds) {
      const key = norm(text);
      const letters = key.match(/\p{L}/gu)?.length ?? 0;
      if (letters < 4) return null;

      let bestDistance = 1;
      if (letters >= 12) bestDistance = 3;
      else if (letters >= 6) bestDistance = 2;
      let closest = null;
      let tied = false;
      for (const record of aliases.values()) {
        const spelling = record.normalise;
        if (Math.abs(spelling.length - key.length) > bestDistance ||
            (allowedIds && !record.entites.some(id => allowedIds.has(id)))) continue;
        const distance = spellingDistance(key, spelling);
        if (distance > bestDistance) continue;
        if (distance === bestDistance && closest) {
          tied = true;
        } else {
          bestDistance = distance;
          closest = record;
          tied = false;
        }
      }
      if (!closest || tied) return null;

      for (const id of closest.entites) {
        if (allowedIds && !allowedIds.has(id)) continue;
        const entity = byId.get(id);
        const label = (entity.formes_reference_fr ?? [entity.libelle_fr]).find(form => norm(form) === closest.normalise);
        if (label) return label;
      }
      return closest.normalise;
    }

    return {resolve,suggest,byId,aliases,entityId};
  }
  function guess(resolver,text,targetId,getTemperature,selectedId,restoring=false,allowedIds=null){
    targetId=resolver.entityId(targetId)??targetId;
    const target=resolver.byId.get(targetId);
    if(!target)throw Error('Entité cible inconnue');
    if(target.libelle_fr_confirme===false)throw Error('Le libellé français de cette cible reste à valider');
    const r=resolver.resolve(text,selectedId,restoring,allowedIds);if(r.statut!=='resolu')return r;
    const same=r.entite_id===targetId,won=same&&r.est_reference_fr;
    const centi=won?10000:same?9999:getTemperature(r.index,target.index);
    return {...r,statut:won?'victoire':same?'appellation_cible':'proposition',gagne:won,temperature_centi:centi,temperature:centi/100};
  }
  const api={norm,createResolver,guess};root.LexicalisEntities=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
