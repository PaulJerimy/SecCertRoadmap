pjViews(()=>({
    mode:viewMode, domain:domainSelect.value, sub:subdomainSelect.value,
    currency:currencySelect.value, spanning:picker.value, zoom:scrZoom, query:query.value,
    filters:Object.fromEntries(metadataFilters.map(f=>[f.field,[...f.selected]]))
}),v=>{
    dismiss();
    manuallySelectedView=true;
    domainSelect.value=v.domain;
    populateSubdomains();
    subdomainSelect.value=v.sub;
    currencySelect.value=v.currency;
    picker.value=v.spanning;
    for(const f of metadataFilters){
        f.selected.clear();
        for(const box of f.checkboxes){
            box.checked=v.filters[f.field]?.includes(box.value)||false;
            if(box.checked)f.selected.add(box.value);
        }
        updateFilterButton(f);
    }
    query.value=v.query;
    terms=query.value.trim().split(/\s+/).map(normalize).filter(Boolean);
    setView(v.mode);
    scrSetZoom(v.zoom);
    currencySelect.dispatchEvent(new Event('change'));
    filterChanged();
});
