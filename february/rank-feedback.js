// One permanent vote per account and certification. Server owns the vote record.
function pjRankFeedback(api,session,votes){
    const choices=new Map(Object.entries(votes||{})),pending=new Set();let current=null;
    function render(parent,cert){
        const id=String(cert.id),root=add(parent,'section','','pj-rank-feedback');root.setAttribute('aria-label','Roadmap rank feedback');current={root,id};
        draw(root,id);
    }
    function draw(root,id,message=''){
        root.replaceChildren();add(root,'strong','Does this certification belong at this rank?');
        const saved=choices.get(id),waiting=pending.has(id);
        if(saved===1||saved===-1){const note=add(root,'p',`Your vote: ${saved===1?'Higher rank':'Lower rank'}.`);note.setAttribute('role','status');return}
        add(root,'p','Vote once to suggest a higher (harder) or lower (easier) placement.');
        const row=add(root,'div','','pj-rank-actions');
        const high=button(row,'Higher rank',()=>vote(1)),low=button(row,'Lower rank',()=>vote(-1));
        high.disabled=low.disabled=waiting;const status=add(root,'p',waiting?'Saving vote...':message,'pj-rank-message');status.setAttribute('role','status');
        async function vote(direction){
            if(pending.has(id)||choices.has(id))return;
            if(!confirm(`Vote for a ${direction===1?'higher':'lower'} rank? You can only vote once for this certification.`))return;
            pending.add(id);draw(root,id);
            let error='';
            try{const result=await api.rankVote({session,certId:id,direction});if(result.direction!==1&&result.direction!==-1)throw Error('Invalid vote response. Reload to check your vote.');choices.set(id,result.direction)}
            catch(e){error=e.message||'Vote could not be saved. Try again.'}
            finally{pending.delete(id);if(current?.id===id)draw(current.root,id,error)}
        }
    }
    return render;
}
