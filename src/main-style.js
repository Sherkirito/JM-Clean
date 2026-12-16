__d(function(global,require,_i,_a,module,exports,deps){
  const RN=require(deps[0]),colors=require(deps[1]).colors;
  const mainStyle=RN.StyleSheet.create({
    container:{flex:1,alignItems:'stretch',backgroundColor:colors.primary,justifyContent:'center'},
    header:{width:'100%',backgroundColor:'transparent',flexDirection:'row',justifyContent:'space-between',position:'absolute',zIndex:111},
    headerLogo:{alignSelf:'center',width:100,height:45,marginLeft:10},
    headerRight:{flexDirection:'row',height:45,alignItems:'center',marginRight:10,paddingTop:0},
    headerGift:{alignSelf:'center'},
    headerSearch:{alignSelf:'center'},
    shadow:{shadowColor:'black',shadowOpacity:2,textShadowRadius:6,textShadowOffset:{width:1,height:3},elevation:4},
    contentContainer:{marginTop:0,flex:1,backgroundColor:colors.primary},
    newest:{backgroundColor:'white',paddingLeft:15,paddingTop:10,marginTop:0,marginBottom:-10},
    newestTitle:{fontSize:15},
    newestColumn:{flex:1,flexDirection:'row',justifyContent:'flex-start',alignItems:'center',padding:6,backgroundColor:'white',marginVertical:10},
    mainList:{},
    categoriesList:{backgroundColor:colors.primary},
    categoriesListContent:{flex:1,flexDirection:'row',justifyContent:'flex-start',alignItems:'center',padding:6,backgroundColor:'white'},
    contentContainerDark:{marginTop:0,flex:1,backgroundColor:colors.primaryDark},
    newestDark:{backgroundColor:colors.backgroundDark,paddingLeft:15,paddingTop:10,marginTop:0,marginBottom:-10},
    newestTitleDark:{fontSize:15,color:'white'},
    newestColumnDark:{flex:1,flexDirection:'row',justifyContent:'flex-start',alignItems:'center',padding:6,backgroundColor:colors.backgroundDark,marginVertical:10},
    mainListDark:{backgroundColor:colors.primaryDark},
    categoriesListDark:{backgroundColor:'black'},
    categoriesListContentDark:{flex:1,flexDirection:'row',justifyContent:'flex-start',alignItems:'center',padding:6,backgroundColor:colors.backgroundDark}
  });
  Object.defineProperty(exports,'__esModule',{value:true});
  exports.mainStyle=mainStyle;
},809,[2,729]);
