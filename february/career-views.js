pjViews(()=>({
    nice:document.getElementById('framework').getAttribute('aria-pressed')==='true',
    dark:document.getElementById('theme').getAttribute('aria-pressed')==='true',
    query:document.getElementById('query').value, category:document.getElementById('category').value
}),v=>{
    for(const [id,flag] of [['framework',v.nice],['theme',v.dark]]){
        const button=document.getElementById(id);
        if((button.getAttribute('aria-pressed')==='true')!==flag)button.click();
    }
    const category=document.getElementById('category'), input=document.getElementById('query');
    category.value=v.category;
    category.dispatchEvent(new Event('change'));
    input.value=v.query;
    input.dispatchEvent(new Event('input'));
});
