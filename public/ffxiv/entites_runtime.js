/* Résolution commune à l'interface et aux tests Node. Aucune température aléatoire. */
(function(root){
  const norm=s=>String(s).toLowerCase().replace(/ß/g,'ss').replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[’‘]/g,"'").replace(/[‑–—]/g,'-').normalize('NFKD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ');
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
    return {resolve,byId,aliases,entityId};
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
