// Bounded, in-memory activity lifecycle. Input focus belongs to at most one session.
export class ActivitySessions {
  constructor(limit=4){this.limit=limit;this.entries=new Map();this.focused=null}
  canOpen(id){return this.entries.has(id)||this.entries.size<this.limit}
  open(id,create){
    if(!this.entries.has(id)){
      if(this.entries.size>=this.limit)throw Error('Close a running activity first (limit '+this.limit+')');
      this.entries.set(id,create());
    }
    this.focused=id;return this.entries.get(id)
  }
  park(){const previous=this.focused;this.focused=null;return previous}
  close(id=this.focused){if(id===this.focused)this.focused=null;return this.entries.delete(id)}
  get(id){return this.entries.get(id)}
  values(){return [...this.entries.values()]}
  list(){return this.values().map(s=>({id:s.app.id,name:s.app.name,phase:s.app.id===this.focused?'foreground':s.app.id==='md.timer'&&s.end?'background':'suspended'}))}
}
