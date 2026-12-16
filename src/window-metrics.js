__d(function(global,require,_i,_a,module,exports,deps){
  const read=require(deps[0]).currentWindow;
  const win={};
  Object.defineProperty(win,'width',{enumerable:true,get:()=>read().width});
  Object.defineProperty(win,'height',{enumerable:true,get:()=>read().height});
  Object.defineProperty(exports,'__esModule',{value:true});
  exports.default={window:win};
},718,[2186]);
