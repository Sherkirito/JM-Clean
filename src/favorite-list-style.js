__d(function(global,require,_i,_a,module,exports,deps){
  const RN=require(deps[0]),layout=require(deps[1]);
  const base=RN.StyleSheet.create({
    listBlock:{backgroundColor:'white',overflow:'hidden',marginBottom:10},
    listTitle:{paddingLeft:5},
    list:{backgroundColor:'white',marginBottom:20},
    listCategory:{right:10,top:12}
  });
  const styles=Object.assign({},base);
  Object.defineProperty(styles,'listCardContainer',{
    enumerable:true,
    get:()=>({width:layout.cardMetrics(layout.tabAvailWidth(),6).cardWidth,padding:3})
  });
  Object.defineProperty(exports,'__esModule',{value:true});
  exports.comicFavoriteListStyle=styles;
},2019,[2,2186]);
