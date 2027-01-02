// One current vote per account and certification; clicking the selected arrow retracts it.
function pjRankFeedback(api,session,votes,eligible=true,weight=1){
    const choices=new Map(Object.entries(votes||{})),pending=new Set();let current=null;
    function render(parent,cert){
        const id=String(cert.id),root=add(parent,'section','','pj-rank-feedback');
        root.setAttribute('aria-label','Roadmap rank feedback');
        add(root,'strong','Rank feedback');
        add(root,'p',eligible?(weight===2?'Your vote counts twice':'Suggest a rank change'):'Unlocks at Practitioner','pj-rank-subtitle');
        const row=add(root,'div','','pj-rank-actions');
        const high=button(row,'▲',()=>vote(id,1)),low=button(row,'▼',()=>vote(id,-1));
        const status=add(root,'p','','pj-rank-message');status.setAttribute('role','status');
        current={root,id,high,low,status};
        draw(current);
    }
    function draw(view,message=''){
        const {id,root,high,low,status}=view,saved=choices.get(id)||0,waiting=pending.has(id);
        for(const [control,direction] of [[high,1],[low,-1]]){
            const active=saved===direction,placement=direction===1?'higher (harder)':'lower (easier)';
            const description=active?'Retract your vote for a '+placement+' rank.':'Suggest a '+placement+' rank.'+(saved?' This replaces your current vote.':'');
            const helper=!eligible&&!active?'Certification voting unlocks at Practitioner.':description;control.title=helper;control.setAttribute('aria-label',helper);
            control.setAttribute('aria-pressed',String(active));control.disabled=waiting||(!eligible&&!active);
        }
        root.setAttribute('aria-busy',String(waiting));
        status.textContent=waiting?'Saving…':message;
    }
    async function vote(id,direction){
        if(pending.has(id))return;
        const desired=choices.get(id)===direction?0:direction;
        if(!eligible&&desired!==0)return;
        pending.add(id);if(current?.id===id)draw(current);
        let error='';
        try{
            const result=await api.rankVote({session,certId:id,direction:desired});
            if(![-1,0,1].includes(result.direction))throw Error('Invalid vote response. Reload to check your vote.');
            if(result.direction===0)choices.delete(id);else choices.set(id,result.direction);
        }catch(e){error=e.message||'Vote could not be saved. Try again.'}
        finally{pending.delete(id);if(current?.id===id)draw(current,error)}
    }
    return render;
}
