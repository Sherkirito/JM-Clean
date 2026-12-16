"""Rebuild the retained Metro graph inside the signed r7 Android shell."""
import argparse
from copy import copy
import hashlib
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
DEFAULT_BASE = ROOT / 'inputs' / 'android-shell-r7.zip'
BASE_HASH = 'eb75e33b2b92f9be58279c5fca1a7a585ca715d9c13006db9ddd676bb7281fc8'
SHELL_HASH = 'af7732b58b25ea4d4e14b11ecaac180e64657cbd9af0ce8f2007ef28d6715841'
META = re.compile(r'\},\s*(\d+),\s*(\[[\d,\s]*\])\s*\);')
REMOVED = {536, 674, 675, 676, 717, 2041, 2042, 2043, 2044, 2045, 2139, 2140, 2142, 2144, 2145, 2152, 2155}

def localize_controls(modules):
    # Patch the native presentation boundaries in the hash-verified RN shell. Keeping
    # the original components preserves refs, input selection and responder behavior.
    edits = {
        212: [('var n=this.props;return C(n)', 'var n=LANG.textProps(this.props);return C(n)')],
        347: [('function x(s){var v,x,T=', 'function x(s){s=LANG.inputProps(s);var v,x,T=')],
        164: [('v={title:n||\'\',message:o||\'\'', "v={title:LANG.lang(n)||'',message:(c&&c.jmVerbatimMessage?o:LANG.lang(o))||''"),
              ('v.buttonNeutral=h.text', 'v.buttonNeutral=LANG.lang(h.text)'),
              ('v.buttonNegative=y.text', 'v.buttonNegative=LANG.lang(y.text)'),
              ('v.buttonPositive=b.text||"OK"', 'v.buttonPositive=LANG.lang(b.text)||"确定"')],
        397: [('t.default.show(s,n)', 't.default.show(LANG.lang(s),n)'),
              ('t.default.showWithGravity(s,n,f)', 't.default.showWithGravity(LANG.lang(s),n,f)'),
              ('t.default.showWithGravityAndOffset(s,n,f,o,u)', 't.default.showWithGravityAndOffset(LANG.lang(s),n,f,o,u)')],
    }
    # Share the existing character dictionary with the embedded chapter page.
    code, deps = modules[654]
    marker = ';return t=t.replace('
    if code.count(marker) != 1 or 'var _=n.t_2_s' not in code:
        raise ValueError('Unexpected character dictionary')
    end = META.search(code).start()
    modules[654] = (code[:end] + ';m.exports.characters=function(){return n.t_2_s}' + code[end:], deps)
    for index, replacements in edits.items():
        code, deps = modules[index]
        for old, new in replacements:
            if code.count(old) != 1:
                raise ValueError(f'Unexpected native control in module {index}')
            code = code.replace(old, new.replace('LANG', f'r(d[{len(deps)}])'))
        deps = [*deps, 651]
        code = code[:META.search(code).start()] + f'}},{index},{json.dumps(deps)});'
        modules[index] = (code, deps)



def configure_detail_scroll(modules):
    # This shell's native animation module disconnects removed scroll nodes before
    # the UI batch creates their replacements. Let the detail screen use JS events
    # for its two parallax offsets. Android still handles scrolling in both views.
    changes = {
        1892: [('useNativeDriver:!0,listener:function(n){t.isCloseToBottom',
                'useNativeDriver:this.props.nativeScroll!==false,listener:function(n){t.isCloseToBottom'),
               ('b.ScrollableTabView,{contentContainerStyles:c', 'b.ScrollableTabView,{nativeScroll:this.props.nativeScroll,contentContainerStyles:c')],
        1896: [('useNativeDriver:!0,listener:this.onScroll','useNativeDriver:this.props.nativeScroll!==false,listener:this.onScroll')]
    }
    for index, substitutions in changes.items():
        code, deps = modules[index]
        for expected, replacement in substitutions:
            if code.count(expected) != 1:
                raise ValueError(f'Unexpected scroll binding in module {index}')
            code = code.replace(expected, replacement)
        modules[index] = code, deps


def _replace_unique(code, old, new, label):
    if code.count(old) != 1:
        raise ValueError(f'Unexpected {label} (count={code.count(old)})')
    return code.replace(old, new)


def _append_dep(modules, index, dep):
    code, deps = modules[index]
    if dep in deps:
        return code, deps, f'r(d[{deps.index(dep)}])'
    ref = f'r(d[{len(deps)}])'
    new_deps = [*deps, dep]
    meta = META.search(code)
    if not meta or meta.end() != len(code):
        raise ValueError(f'Unexpected module trailer in {index}')
    code = code[:meta.start()] + f'}},{index},{json.dumps(new_deps)});'
    return code, new_deps, ref


def adapt_tablet_layout(modules):
    # Make StickyParallaxHeader constants & styles read live window dimensions.
    code, deps = modules[1877]
    code = _replace_unique(
        code, 'e.default=_',
        "Object.defineProperties(_,{deviceWidth:{get:function(){return n.Dimensions.get('window').width;}},"
        "deviceHeight:{get:function(){return n.Dimensions.get('window').height;}}});"
        "_.responsiveHeight=function(v){return n.Dimensions.get('window').height*(v/100);};"
        "_.responsiveWidth=function(v){return n.Dimensions.get('window').width*(v/100);};"
        "e.default=_",
        '1877 constants')
    modules[1877] = code, deps

    code, deps = modules[1899]
    code = _replace_unique(code, "width:o,position:'absolute'", "width:'100%',position:'absolute'", '1899 toolbarWrapper')
    code = _replace_unique(code, "width:o+.5,justifyContent:'flex-end'", "width:'100%',justifyContent:'flex-end'", '1899 headerStyle')
    modules[1899] = code, deps

    code, deps = modules[1892]
    code = _replace_unique(
        code,
        "var s=l.props.initialPage,c=h.Dimensions.get('window').width,u=new P(s*c),p=new P(c);",
        "var s=l.props.initialPage,c=h.Dimensions.get('window').width,u=new P(s*c),p=new P(c);l._p=p;",
        '1892 constructor')
    code = _replace_unique(
        code,
        "null==(t=(n=this.props).onRef)||t.call(n,this)",
        "null==(t=(n=this.props).onRef)||t.call(n,this),this._onDim=function(){o.forceUpdate();},this._dimSub=h.Dimensions.addEventListener('change',this._onDim)",
        '1892 mount')
    code = _replace_unique(
        code,
        "this.scrollY.removeAllListeners(),null==(t=(n=this.props).onRef)||t.call(n,null)",
        "(this._dimSub&&this._dimSub.remove?this._dimSub.remove():h.Dimensions.removeEventListener&&h.Dimensions.removeEventListener('change',this._onDim)),this.scrollY.removeAllListeners(),null==(t=(n=this.props).onRef)||t.call(n,null)",
        '1892 unmount')
    code = _replace_unique(
        code,
        "return f.default.createElement(h.View,{style:v.default.container}",
        "return f.default.createElement(h.View,{style:v.default.container,onLayout:function(ev){var w=ev.nativeEvent.layout.width;if(w>0&&Math.round(w)!==Math.round(t.state.containerWidth)){t._p&&t._p.setValue(w);t.setState({containerWidth:w});}}}",
        '1892 root onLayout')
    modules[1892] = code, deps

    code, deps = modules[1894]
    code = _replace_unique(
        code,
        ").adjustPrevious=function(t){t<=Math.floor(n.currentXPosition/(.3*v.constants.deviceWidth))&&(n.currentXPosition=.3*v.constants.deviceWidth*t,n.scrollView.scrollTo({x:n.currentXPosition}))},n.adjustNext=function(t){var o=v.constants.deviceWidth+n.currentXPosition-.3*v.constants.deviceWidth*(t+1);o<0&&(n.currentXPosition=n.currentXPosition-o,n.scrollView.scrollTo({x:n.currentXPosition}))},n.scrollToTab=function(t){var o=n.props.tabs;o.length>3&&(0===t?(n.scrollView.scrollTo({x:0}),n.currentXPosition=0):t!==o.length-1?(n.adjustPrevious(t-1),n.adjustNext(t+1)):(n.scrollView.scrollToEnd(),n.currentXPosition=.3*v.constants.deviceWidth*o.length-v.constants.deviceWidth))}",
        ").tabW=function(){var cw=n.props.containerWidth||v.constants.deviceWidth;return Math.min(132,.3*cw);},n.adjustPrevious=function(t){var tw=n.tabW();t<=Math.floor(n.currentXPosition/tw)&&(n.currentXPosition=tw*t,n.scrollView.scrollTo({x:n.currentXPosition}))},n.adjustNext=function(t){var cw=n.props.containerWidth||v.constants.deviceWidth,tw=n.tabW(),o=cw+n.currentXPosition-tw*(t+1);o<0&&(n.currentXPosition=n.currentXPosition-o,n.scrollView.scrollTo({x:n.currentXPosition}))},n.scrollToTab=function(t){var o=n.props.tabs,cw=n.props.containerWidth||v.constants.deviceWidth,tw=n.tabW();o.length>3&&(0===t?(n.scrollView.scrollTo({x:0}),n.currentXPosition=0):t!==o.length-1?(n.adjustPrevious(t-1),n.adjustNext(t+1)):(n.scrollView.scrollToEnd(),n.currentXPosition=Math.max(0,tw*o.length-cw)))}",
        '1894 scrollToTab')
    code = _replace_unique(
        code,
        "C=this.state.tabUnderlineWidth,w=s.length>3?.3*v.constants.deviceWidth:.33*v.constants.deviceWidth",
        "C=this.state.tabUnderlineWidth,cw=o.containerWidth||v.constants.deviceWidth,w=s.length>3?Math.min(132,.3*cw):cw/Math.max(1,s.length)",
        '1894 tab width')
    modules[1894] = code, deps

    code, deps = modules[1896]
    code = _replace_unique(
        code,
        "var P=h.StyleSheet.create({container:{flex:1}}),k=y.default.deviceWidth,",
        "var P=h.StyleSheet.create({container:{flex:1}}),",
        '1896 static deviceWidth')
    code = _replace_unique(
        code,
        "var c=o.props.initialPage,u=new h.Animated.Value(c*k),s=new h.Animated.Value(k);",
        "var k=h.Dimensions.get('window').width,c=o.props.initialPage,u=new h.Animated.Value(c*k),s=new h.Animated.Value(k);",
        '1896 ctor deviceWidth')
    code = _replace_unique(
        code,
        "u.addListener(function(n){var t=n.value;return y(t/k)})",
        "u.addListener(function(n){var t=n.value,w=o.state.containerWidth||h.Dimensions.get('window').width;return y(w>0?t/w:0)})",
        '1896 scroll listener')
    modules[1896] = code, deps

    code, deps = modules[1589]
    code = _replace_unique(
        code,
        "this.requestAnimationFrame(function(){n.goToPage(n.state.currentPage)})",
        "requestAnimationFrame(function(){n.goToPage(n.state.currentPage)})",
        '1589 requestAnimationFrame')
    modules[1589] = code, deps

    # Center modals with maxWidth on tablets.
    code, deps = modules[826]
    code = _replace_unique(
        code,
        "{'mainContainer':{'backgroundColor':",
        "{'mainContainer':{'width':'100%','maxWidth':460,'alignSelf':'center','backgroundColor':",
        '826 mainContainer')
    modules[826] = code, deps

    # LoginModal (1639): prevent input squishing when soft keyboard opens in landscape.
    code, deps = modules[1639]
    code = _replace_unique(code, "{'isVisible':_0x271bdb,", "{'onBackButtonPress':_0x149167,'isVisible':_0x271bdb,", '1639 backButton')
    code = _replace_unique(
        code,
        "h[_0x41e63f(0xf8)],null,",
        "h[_0x41e63f(0xf8)],{'keyboardShouldPersistTaps':'handled','showsVerticalScrollIndicator':true,'style':{'flexShrink':1,'flexGrow':0,'width':'100%'}},",
        '1639 ScrollView')
    if code.count("'marginTop':0x32,'marginBottom':0x0") != 3:
        raise ValueError('Unexpected 1639 button marginTop count')
    code = code.replace("'marginTop':0x32,'marginBottom':0x0", "'marginTop':12,'marginBottom':0x0")
    if code.count("'paddingBottom':0x8") != 2:
        raise ValueError('Unexpected 1639 paddingBottom count')
    code = code.replace("'paddingBottom':0x8", "'paddingBottom':4")
    code = _replace_unique(
        code,
        "{'mainContainer':{'backgroundColor':_0x1530bc(0xc8)+_0x1530bc(0x150),'padding':0xa,'justifyContent':_0x1530bc(0x112),'alignItems':_0x1530bc(0x112),'borderRadius':0x4,'borderColor':_0x1530bc(0x17e)+_0x1530bc(0xff)}",
        "{'mainContainer':{'width':'92%','maxWidth':440,'maxHeight':'94%','alignSelf':'center','backgroundColor':_0x1530bc(0xc8)+_0x1530bc(0x150),'padding':8,'justifyContent':_0x1530bc(0x112),'alignItems':_0x1530bc(0x112),'borderRadius':10,'borderColor':_0x1530bc(0x17e)+_0x1530bc(0xff)}",
        '1639 mainContainer')
    code = _replace_unique(
        code,
        "'mainContent':{'justifyContent':_0x1530bc(0x112),'width':_0x1530bc(0x15f),'padding':0x14}",
        "'mainContent':{'justifyContent':_0x1530bc(0x112),'width':_0x1530bc(0x15f),'paddingHorizontal':20,'paddingVertical':10,'maxHeight':'100%'}",
        '1639 mainContent')
    code = _replace_unique(
        code,
        "'mainTitle':{'color':_0x1530bc(0xd9),'paddingTop':0xa,'paddingBottom':0xf,'fontSize':0xe,",
        "'mainTitle':{'color':_0x1530bc(0xd9),'paddingTop':4,'paddingBottom':8,'fontSize':16,'fontWeight':'bold',",
        '1639 mainTitle')
    code = _replace_unique(
        code,
        "'paddingHorizontal':0x14,'paddingVertical':0x5},'btnText':{'color':_0x1530bc(0xd9),'fontSize':0xc}",
        "'paddingHorizontal':20,'paddingVertical':8},'btnText':{'color':_0x1530bc(0xd9),'fontSize':13,'fontWeight':'600'}",
        '1639 btn')
    code = _replace_unique(
        code,
        "'textInput':{'paddingVertical':0x0,'paddingLeft':0xa,'borderRadius':0x5,'fontSize':0xb,'backgroundColor':_0x1530bc(0xd9),'height':0x1e,'width':_0x1530bc(0x15f)},'itemText':{'fontSize':0xc,",
        "'textInput':{'paddingVertical':0,'paddingHorizontal':10,'borderRadius':6,'fontSize':14,'color':'#222','backgroundColor':_0x1530bc(0xd9),'height':38,'width':_0x1530bc(0x15f)},'itemText':{'fontSize':13,",
        '1639 textInput')
    modules[1639] = code, deps

    # Categories (1661): inMainTab=True
    code, deps, L = _append_dep(modules, 1661, 2186)
    focus_snippet = "this[_0x45fa68(0x26a)+'be']=this[_0x45fa68(0x2c2)][_0x45fa68(0x1dc)][_0x45fa68(0x2ea)+'r'](_0x2d919e[_0x45fa68(0x216)],function(){var _0x37500d=_0x45fa68,_0xc71bdf={'wgCRY':function(_0x180f37,_0x1da241,_0x3800e6){var _0x5e0ceb=_0x3774;return _0x3ac1dd[_0x5e0ceb(0x2d3)](_0x180f37,_0x1da241,_0x3800e6);}};_0x56c065[_0x37500d(0x21f)]({'showStatusBar':!_0x56c065[_0x37500d(0x1fd)][_0x37500d(0x2ee)+_0x37500d(0x19f)],'showBanner':!(-0x1*-0x1607+-0x116*-0x22+-0x1*0x3af2)},function(){var _0x1e7c3a=_0x37500d;_0xc71bdf[_0x1e7c3a(0x1d9)](setTimeout,function(){var _0x48c238=_0x1e7c3a;_0x56c065[_0x48c238(0x21f)]({'showStatusBar':!_0x56c065[_0x48c238(0x1fd)][_0x48c238(0x2ee)+_0x48c238(0x19f)],'showBanner':!(0x17fd+0x1*0x62f+-0x1e2c)});},-0x7df*0x2+-0x94*0x34+-0x6*-0x7b3);});}),"
    code = _replace_unique(code, focus_snippet, "this[_0x45fa68(0x26a)+'be']=function(){},", '1661 focus listener')
    cat_m = f"(this.props.layout?this.props.layout:{L}.read({L}.tabAvailWidth()))"
    cat_m_self = f"(_0x40db69.props.layout?_0x40db69.props.layout:{L}.read({L}.tabAvailWidth()))"
    cat_m_item = f"(_0x506a52.props.layout?_0x506a52.props.layout:{L}.read({L}.tabAvailWidth()))"
    code = _replace_unique(code, "_0x5ecdf3=[{'items':_[_0x578f4e(0x24a)][_0x578f4e(0x259)](_0x3c1a47)}]",
                           f"_0x5ecdf3=[{{'items':_[_0x578f4e(0x24a)][_0x578f4e(0x259)](_0x3c1a47,{cat_m}.cols)}}]", '1661 modifyData render')
    code = _replace_unique(code, "(_0x4cf517=_[_0x47d8f3(0x24a)][_0x47d8f3(0x259)](_0x4cf517))",
                           f"(_0x4cf517=_[_0x47d8f3(0x24a)][_0x47d8f3(0x259)](_0x4cf517,{cat_m_item}.cols))", '1661 modifyData item')
    code = _replace_unique(code, "function(){return 0x11e4+-0xf4b+0x52*-0x5;}",
                           f"function(){{return {cat_m_self}.rowHeight;}}", '1661 heightForIndexPath')
    code = _replace_unique(code, "'scrollEnabled':_0x2d919e[_0x578f4e(0x27c)](_0x2d919e[_0x578f4e(0x282)],_0x47f4f7),'style':{'flex':0x1,'paddingTop':0x2d}",
                           f"'key':'cat-'+(_0x2d919e[_0x578f4e(0x1b0)](_0x2d919e[_0x578f4e(0x282)],_0x47f4f7)?'web':({cat_m}.cols+'-'+{cat_m}.rowHeight)),'scrollEnabled':_0x2d919e[_0x578f4e(0x27c)](_0x2d919e[_0x578f4e(0x282)],_0x47f4f7),'style':{{'flex':0x1,'paddingTop':0x2d}}", '1661 LargeList key')
    code = _replace_unique(code, "{'key':_0x482373,'item':_0x229ebf,'categoryStyle':k[_0xf2be01(0x1e5)+_0xf2be01(0x190)+'le'][_0xf2be01(0x1e4)+'ry'],'containerStyle':k[_0xf2be01(0x1e5)+_0xf2be01(0x190)+'le'][_0xf2be01(0x1f4)+_0xf2be01(0x2cf)]}",
                           f"{{'key':_0x482373,'item':_0x229ebf,'categoryStyle':k[_0xf2be01(0x1e5)+_0xf2be01(0x190)+'le'][_0xf2be01(0x1e4)+'ry'],'containerStyle':{{'width':{cat_m_item}.cardWidth,'padding':3}}}}", '1661 card containerStyle')
    code = _replace_unique(code, "e[_0x4da0a7(0x24a)]=G;", f"e[_0x4da0a7(0x24a)]={L}.withLayout(G,true);", '1661 export')
    modules[1661] = code, deps

    # MoreList (2047): inMainTab=False
    code, deps, L = _append_dep(modules, 2047, 2186)
    code = _replace_unique(code, "_0x35fdb2=[{'items':B[_0x3d7368(0x97)][_0x3d7368(0xd6)](_0x5c748d)}]",
                           f"_0x35fdb2=[{{'items':B[_0x3d7368(0x97)][_0x3d7368(0xd6)](_0x5c748d,(this.props.layout||{L}.read()).cols)}}]", '2047 modifyData render')
    code = _replace_unique(code, "_0x4ed6a7=B[_0x3fae67(0x97)][_0x3fae67(0xd6)](_0xa68c8b[_0x3fae67(0xbe)][_0x3fae67(0x88)])",
                           f"_0x4ed6a7=B[_0x3fae67(0x97)][_0x3fae67(0xd6)](_0xa68c8b[_0x3fae67(0xbe)][_0x3fae67(0x88)],(_0x27f12e.props.layout||{L}.read()).cols)", '2047 modifyData item')
    code = _replace_unique(code, "function(){return-0x8*0x241+0x21c6+-0x1*0xebf;}",
                           f"function(){{return (_0x431d71.props.layout||{L}.read()).rowHeight;}}", '2047 heightForIndexPath')
    code = _replace_unique(code, "'data':_0x35fdb2,'heightForSection'",
                           f"'key':'ml-'+((this.props.layout||{L}.read()).cols+'-'+(this.props.layout||{L}.read()).rowHeight),'data':_0x35fdb2,'heightForSection'", '2047 LargeList key')
    code = _replace_unique(code, "{'key':_0xfe58b2,'item':_0x2b9eaf,'categoryStyle':k[_0x12f314(0xcd)+_0x12f314(0x103)+'le'][_0x12f314(0x8c)+'ry'],'containerStyle':k[_0x12f314(0xcd)+_0x12f314(0x103)+'le'][_0x12f314(0xe5)+_0x12f314(0xa8)]}",
                           f"{{'key':_0xfe58b2,'item':_0x2b9eaf,'categoryStyle':k[_0x12f314(0xcd)+_0x12f314(0x103)+'le'][_0x12f314(0x8c)+'ry'],'containerStyle':{{'width':(_0x27f12e.props.layout||{L}.read()).cardWidth,'padding':3}}}}", '2047 card containerStyle')
    code = _replace_unique(code, "e[_0x8bb3e(0x97)]=j;", f"e[_0x8bb3e(0x97)]={L}.withLayout(j,false);", '2047 export')
    modules[2047] = code, deps

    # Week (2050): subclassed by week-screen.js, so keep class export intact & call L.read() directly.
    code, deps, L = _append_dep(modules, 2050, 2186)
    code = _replace_unique(code, "_0x359ab8=[{'items':_[_0x350f9b(0x1ba)][_0x350f9b(0x200)](_0xa7d9bf)}]",
                           f"_0x359ab8=[{{'items':_[_0x350f9b(0x1ba)][_0x350f9b(0x200)](_0xa7d9bf,{L}.read().cols)}}]", '2050 modifyData render')
    code = _replace_unique(code, "_0x4b5207=_[_0x31ff24(0x1ba)][_0x31ff24(0x200)](_0x501f0f)",
                           f"_0x4b5207=_[_0x31ff24(0x1ba)][_0x31ff24(0x200)](_0x501f0f,{L}.read().cols)", '2050 modifyData item')
    code = _replace_unique(code, "function(){return-0x1d97+0xa12+0x1484;}",
                           f"function(){{return {L}.read().rowHeight;}}", '2050 heightForIndexPath')
    code = _replace_unique(code, "'data':_0x359ab8,'heightForSection'",
                           f"'key':'wk-'+{L}.read().cols+'-'+{L}.read().rowHeight,'data':_0x359ab8,'heightForSection'", '2050 LargeList key')
    code = _replace_unique(code, "{'key':_0x28057c,'item':_0x3f62f3,'categoryStyle':b[_0x4cf988(0x1c0)+_0x4cf988(0x18f)+'le'][_0x4cf988(0x217)+'ry'],'containerStyle':b[_0x4cf988(0x1c0)+_0x4cf988(0x18f)+'le'][_0x4cf988(0x1f7)+_0x4cf988(0x231)]}",
                           f"{{'key':_0x28057c,'item':_0x3f62f3,'categoryStyle':b[_0x4cf988(0x1c0)+_0x4cf988(0x18f)+'le'][_0x4cf988(0x217)+'ry'],'containerStyle':{{'width':{L}.read().cardWidth,'padding':3}}}}", '2050 card containerStyle')
    modules[2050] = code, deps

    # SerializationList (2049): functional component, standalone route
    code, deps, L = _append_dep(modules, 2049, 2186)
    code = _replace_unique(code, "{'paddingLeft':_0x390e68[_0x414c7f(0x173)](_0x390e68[_0x414c7f(0x19c)](-0x130a*0x1+-0x17f1+0x2afb+0.040000000000000036,b[_0x414c7f(0x1cc)][_0x414c7f(0x16f)][_0x414c7f(0x18d)]),-0x8bd*-0x2+-0x15e4+0x236*0x2)}",
                           "{'paddingHorizontal':6}", '2049 paddingHorizontal')
    code = _replace_unique(code, "'numColumns':0x3",
                           f"'key':'sr-'+{L}.read().cols,'numColumns':{L}.read().cols", '2049 numColumns')
    code = _replace_unique(code, "'containerStyle':S[_0x2e3e83(0x1df)+_0x2e3e83(0x1ce)+'le'][_0x2e3e83(0x1a8)+_0x2e3e83(0x15f)]",
                           f"'containerStyle':{{'width':{L}.read().cardWidth,'padding':3}}", '2049 containerStyle')
    code = _replace_unique(code, "e[_0x1cafa6(0x1cc)]=x;", f"e[_0x1cafa6(0x1cc)]={L}.withLayout(x,false);", '2049 export')
    modules[2049] = code, deps

    # Favorites (2018): inside Member tab
    code, deps, L = _append_dep(modules, 2018, 2186)
    code = _replace_unique(code, "'paddingLeft':_0x11645f[_0x321a6b(0x2d3)](_0x11645f[_0x321a6b(0x2d7)](-0x949*-0x1+0x9*-0x29a+0x1*0xe21+0.040000000000000036,I[_0x321a6b(0x248)][_0x321a6b(0x1fa)][_0x321a6b(0x2d4)]),-0x107b+0x403*0x3+0x474),'paddingRight':_0x11645f[_0x321a6b(0x2d3)](_0x11645f[_0x321a6b(0x2d7)](-0x4*0x89b+0x118*-0x1d+0xf9*0x44+0.040000000000000036,I[_0x321a6b(0x248)][_0x321a6b(0x1fa)][_0x321a6b(0x2d4)]),0xd7b+-0x1d39*-0x1+-0x2ab2)",
                           "'paddingHorizontal':6", '2018 paddingHorizontal')
    code = _replace_unique(code, "'data':_0x1237f9,'numColumns':0x3",
                           f"'key':'fav-'+(this.props.layout||{L}.read({L}.tabAvailWidth())).cols,'data':_0x1237f9,'numColumns':(this.props.layout||{L}.read({L}.tabAvailWidth())).cols", '2018 numColumns')
    code = _replace_unique(code, "'containerStyle':y[_0x4de175(0x2fc)+_0x4de175(0x2d6)+'le'][_0x4de175(0x302)+_0x4de175(0x2a7)]",
                           f"'containerStyle':{{'width':(_0x229510.props.layout||{L}.read({L}.tabAvailWidth())).cardWidth,'padding':3}}", '2018 containerStyle')
    code = _replace_unique(code, "e[_0x1037fc(0x248)]=D;", f"e[_0x1037fc(0x248)]={L}.withLayout(D,true);", '2018 export')
    modules[2018] = code, deps

    # HistoryGrid (2036): inside Member tab
    code, deps, L = _append_dep(modules, 2036, 2186)
    code = _replace_unique(code, "'paddingLeft':_0x5aa6d0[_0x33fb00(0x214)](_0x5aa6d0[_0x33fb00(0x1f6)](-0x216e+-0x16e3+-0x1*-0x3851+0.040000000000000036,v[_0x33fb00(0x1e5)][_0x33fb00(0x21e)][_0x33fb00(0x217)]),-0x19c6+0x1a*-0x92+0x289c)",
                           "'paddingHorizontal':6", '2036 paddingHorizontal')
    code = _replace_unique(code, "'data':_0x10169a,'numColumns':0x3",
                           f"'key':'hg-'+(this.props.layout||{L}.read({L}.tabAvailWidth())).cols,'data':_0x10169a,'numColumns':(this.props.layout||{L}.read({L}.tabAvailWidth())).cols", '2036 numColumns')
    code = _replace_unique(code, "'containerStyle':y[_0x21b809(0x1e8)+_0x21b809(0x1c5)+'le'][_0x21b809(0x23f)+_0x21b809(0x1cf)]",
                           f"'containerStyle':{{'width':(_0x2618b5.props.layout||{L}.read({L}.tabAvailWidth())).cardWidth,'padding':3}}", '2036 containerStyle')
    code = _replace_unique(code, "e[_0xf50bea(0x1e5)]=R;", f"e[_0xf50bea(0x1e5)]={L}.withLayout(R,true);", '2036 export')
    modules[2036] = code, deps

    # Creator (2051) & CreatorWork (2052)
    code, deps, L = _append_dep(modules, 2051, 2186)
    code = _replace_unique(code, "'width':w[_0x260750(0x187)][_0x260750(0x239)][_0x260750(0x18b)]/(-0x1446+0xfe9+0x5ed)*(0x1*0x1021+0x21f0+-0x3199)-(-0x74*-0x2+-0x20fc*-0x1+0x10ea*-0x2)", "'width':108", '2051 avatar')
    code = _replace_unique(code, "'width':w[_0x260750(0x187)][_0x260750(0x239)][_0x260750(0x18b)],'aspectRatio':3.3333333333333335", "'width':'100%','height':160", '2051 bg')
    code = _replace_unique(code, "'numColumns':0x2",
                           f"'key':'cr-'+({L}.read().width>=900?4:{L}.read().width>=600?3:2),'numColumns':({L}.read().width>=900?4:{L}.read().width>=600?3:2)", '2051 numColumns')
    code = _replace_unique(code, "e[_0x260750(0x187)]=T;", f"e[_0x260750(0x187)]={L}.withLayout(T,false);", '2051 export')
    modules[2051] = code, deps

    code, deps, L = _append_dep(modules, 2052, 2186)
    code = _replace_unique(code, "'width':k[_0x270846(0x158)][_0x270846(0x16e)][_0x270846(0x134)]/(0xe43+-0x337*0x1+-0x2*0x4be)*(0x16c4+-0xc0d+0x3d*-0x2b)-(0x3d6*-0x5+0xec3+-0x47b*-0x1)", "'width':108", '2052 avatar')
    code = _replace_unique(code, "'width':k[_0x270846(0x158)][_0x270846(0x16e)][_0x270846(0x134)],'aspectRatio':0x2", "'width':'100%','height':160", '2052 bg')
    code = _replace_unique(code, "'numColumns':0x2",
                           f"'key':'cw-'+({L}.read().width>=900?4:{L}.read().width>=600?3:2),'numColumns':({L}.read().width>=900?4:{L}.read().width>=600?3:2)", '2052 numColumns')
    code = _replace_unique(code, "e[_0x270846(0x158)]=S;", f"e[_0x270846(0x158)]={L}.withLayout(S,false);", '2052 export')
    modules[2052] = code, deps

    # MoreCategories (2111)
    code, deps, L = _append_dep(modules, 2111, 2186)
    code = _replace_unique(
        code,
        "e[_0x45eba2(0x187)]=D;",
        f"e[_0x45eba2(0x187)]={L}.withLayout(D,false);",
        '2111 export')
    end_marker = "'paddingTop':_0x45eba2(0x161)===f[_0x45eba2(0x1c2)]['OS']?f[_0x45eba2(0x1b3)][_0x45eba2(0x183)+_0x45eba2(0x15b)]:0x1bff+0x1*-0x107b+-0x1*0xb84}});"
    code = _replace_unique(
        code,
        end_marker,
        end_marker + f"var _oItem=O[_0x45eba2(0x196)];O=Object.assign({{}},O);Object.defineProperty(O,_0x45eba2(0x196),{{enumerable:true,get:function(){{var w={L}.read().width,n=w>=900?7:w>=600?5:4;return Object.assign({{}},_oItem,{{width:Math.floor((w-20)/n)-5}});}}}});",
        '2111 O.item getter')
    modules[2111] = code, deps

    # CommentFooter (1657): replace width:'90%' with flex:1, dock cleanly without floating overlap, dark mode support.
    code, deps = modules[1657]
    if code.count("'width':_0x5cf23e[_0xcc595(0x1a2)],'height':0x28,") != 2:
        raise ValueError('Unexpected 1657 input width count')
    code = code.replace("'width':_0x5cf23e[_0xcc595(0x1a2)],'height':0x28,", "'flex':1,'height':0x28,")
    pos_old = "[{'position':_0x5cf23e[_0xcc595(0x17b)],'bottom':0x0,'zIndex':0xa},_0x5cf23e[_0xcc595(0x1a5)](null,_0x4e5a15)?_0x4e5a15:{}]"
    if code.count(pos_old) != 2:
        raise ValueError('Unexpected 1657 container position count')
    code = code.replace(pos_old, "[{'position':'relative','zIndex':10,'width':'100%','maxWidth':820,'alignSelf':'center'},_0x5cf23e[_0xcc595(0x1a5)](null,_0x4e5a15)?_0x4e5a15:{}]")
    if code.count("'backgroundColor':_0x5cf23e[_0xcc595(0x191)],") != 2:
        raise ValueError('Unexpected 1657 backgroundColor count')
    code = code.replace("'backgroundColor':_0x5cf23e[_0xcc595(0x191)],", "'backgroundColor':('1'===g.darkMode?'#1c1c1e':'#f8f9fa'),'borderTopWidth':0,")
    modules[1657] = code, deps

    # CommentModal (2112): dark mode background & docked footer spacing & centered comicCard.
    code, deps = modules[2112]
    code = _replace_unique(
        code,
        "{'style':B[_0x7addf2(0xd1)]}",
        "{'style':[B[_0x7addf2(0xd1)],{'backgroundColor':'1'===g.darkMode?'#121214':'#f2f3f5'}]}",
        '2112 container dark')
    code = _replace_unique(
        code,
        "'paddingBottom':0x32},'comicCard':{'padding':0x8,",
        "'paddingBottom':0},'comicCard':{'width':'100%','maxWidth':800,'alignSelf':'center','padding':10,",
        '2112 comicCard')
    modules[2112] = code, deps

    # NewThemeModal (2113): centered flexible composer on tablet.
    code, deps = modules[2113]
    code = _replace_unique(
        code,
        "{'style':{'height':_0x44bbee[_0x3239a9(0x12b)](h[_0x3239a9(0xe6)][_0x3239a9(0xc9)][_0x3239a9(0x144)],0x446*-0x1+0x27*0xbf+-0x1*0x180b)}}",
        "{'style':{'flex':1,'width':'100%','maxWidth':820,'alignSelf':'center','padding':16}}",
        '2113 composer box')
    code = _replace_unique(
        code,
        "{'width':_0x44bbee[_0x3239a9(0x115)]}",
        "{'flex':1,'width':'100%','fontSize':15,'textAlignVertical':'top'}",
        '2113 TextInput')
    modules[2113] = code, deps


def make_bundle(original):
    prelude, *parts = original.split('__d(')
    modules = {}
    trailer = ''
    for index, part in enumerate(parts):
        meta = META.search(part)
        if int(meta[1]) != index:
            raise ValueError(f'Unexpected module {index}')
        modules[index] = ('__d(' + part[:meta.end()], json.loads(meta[2]))
        if index == len(parts)-1:
            trailer = part[meta.end():].split('//# sourceMappingURL')[0]
    src = ROOT / 'src'
    for file in sorted(src.glob('*.js')):
        if file.name in {'reader-protection.js', 'reader-layout.js'}:
            continue
        code = file.read_text(encoding='utf-8-sig').strip()
        if file.name == 'reader.js':
            code = code.replace('__READER_LAYOUT__', json.dumps((src / 'reader-layout.js').read_text('utf-8')))
            guard = ';(' + (src / 'reader-protection.js').read_text('utf-8') + ')();true;'
            code = code.replace('__READER_PROTECTION__', json.dumps(guard))
        meta = META.search(code)
        if not meta or meta.end() != len(code):
            raise ValueError(f'Invalid module file {file}')
        modules[int(meta[1])] = (code, json.loads(meta[2]))
    vendor = ROOT / 'vendor' / 're2js'
    engine = (vendor / 're2js.cjs').read_text('utf-8')
    license_text = (vendor / 'LICENSE').read_text('utf-8')
    modules[2172] = ('__d(function(global,require,_i,_a,module,exports){\n/*' + license_text +
                     '*/\nconst globalThis=global;\n' + engine + '\n},2172,[]);', [])
    localize_controls(modules)
    configure_detail_scroll(modules)
    code, deps = modules[447]
    marker = 'getStateForAction:function(t,s,y){var c=y.routeParamList;'
    if code.count(marker) != 1:
        raise ValueError('Unexpected StackRouter in Android shell')
    code = code.replace(marker, marker + f's=r(d[{len(deps)}]).forStack(t,s);')
    deps = [*deps, 2179]
    modules[447] = (code[:META.search(code).start()] + f'}},447,{json.dumps(deps)});', deps)
    code, deps = modules[826]
    marker = "'isVisible':_0x5290b1,'onSwipeComplete':"
    if code.count(marker) != 1:
        raise ValueError('Unexpected modal picker in Android shell')
    modules[826] = (code.replace(marker, "'onBackButtonPress':_0x5abb75," + marker), deps)
    code, deps = modules[2107]
    marker = "'visible':_0x5b1081,'transparent':"
    if code.count(marker) != 1:
        raise ValueError('Unexpected detail dialog in Android shell')
    modules[2107] = (code.replace(marker, "'onRequestClose':_0x29cb5d," + marker), deps)
    # Keep the shell's folder editing and card UI. Replace only the footer and
    # pagination callbacks, whose original implementations own a second cursor.
    code, deps = modules[2018]
    for start, end, body in [
        ('var _0x280c53=_0x5e9488,_0x556a34=', '},_0x229510[_0x5e9488(0x1ea)',
         'return r(d[23]).footer(_0x229510,V,E.colors,g.darkMode);'),
        ('var _0x538b42=_0x5e9488,_0x5aabfb,', '},_0x229510[_0x5e9488(0x23b)]={',
         'return r(d[23]).loadMore(_0x229510,T.API_FAVORITE_LIST);'),
    ]:
        if code.count(start)!=1 or code.count(end)!=1 or len(deps)!=23:
            raise ValueError('Unexpected favorites panel in Android shell')
        left=code.index(start)
        code=code[:left]+body+code[code.index(end,left):]
    deps=[*deps,2178]
    modules[2018]=(code[:META.search(code).start()]+f'}},2018,{json.dumps(deps)});',deps)
    adapt_tablet_layout(modules)
    alive = set()
    pending = [int(i) for i in re.findall(r'__r\((\d+)\)',trailer)]
    if not pending:
        raise ValueError('Missing entry point')
    while pending:
        index = pending.pop()
        if index not in alive:
            alive.add(index)
            pending.extend(modules[index][1])
    if alive & REMOVED:
        raise ValueError(f'Removed screen is reachable: {alive & REMOVED}')
    print(f'{len(alive)} retained, {len(modules)-len(alive)} unreachable Metro modules excluded')
    return prelude + '\n'.join(modules[i][0] for i in sorted(alive)) + trailer

def replace_pool_string(blob, pool, old, new):
    """Repoint the existing string index, preserving XML and resource references."""
    data = bytearray(blob)
    kind, header, size, count, _, flags, strings, styles = struct.unpack_from('<HH6I', data, pool)
    if kind != 1 or flags & 1:
        raise ValueError('Expected an unsorted Android string pool')
    def encode(value):
        wide = value.encode('utf-16le')
        if flags & 0x100:
            utf8 = value.encode('utf-8')
            return bytes([len(wide)//2, len(utf8)]) + utf8 + bytes(1)
        return struct.pack('<H', len(wide)//2) + wide + bytes(2)
    before, after = encode(old), encode(new)
    matches = []
    for i in range(count):
        slot = pool + header + 4*i
        offset, = struct.unpack_from('<I', data, slot)
        start = pool + strings + offset
        if data[start:start+len(before)] == before:
            matches.append(slot)
    if len(matches) != 1:
        raise ValueError(f'Expected exactly one {old} string')
    end = styles or size
    after += bytes(-len(after) % 4)
    struct.pack_into('<I', data, matches[0], end - strings)
    struct.pack_into('<I', data, pool+4, size+len(after))
    if styles:
        struct.pack_into('<I', data, pool+24, styles+len(after))
    struct.pack_into('<I', data, 4, len(data)+len(after))
    data[pool+end:pool+end] = after
    return data

def update_version(manifest):
    # Binary XML resource map maps an attribute name index to its Android ID.
    data = bytearray(manifest)
    pos = 8
    names = ()
    while pos < len(data):
        kind, header, length = struct.unpack_from('<HHI', data, pos)
        if length < header or not length:
            raise ValueError('Bad manifest')
        if kind == 0x180:
            names = struct.unpack_from(f'<{(length-header)//4}I', data, pos+header)
        if kind == 0x102:
            start, stride, count = struct.unpack_from('<HHH', data, pos+24)
            for i in range(count):
                at = pos+16+start+i*stride
                name = struct.unpack_from('<I', data, at+4)[0]
                if name < len(names) and names[name] == 0x0101021b:
                    if not data[at+15] in (0x10,0x11):
                        raise ValueError('Expected integer versionCode')
                    struct.pack_into('<I', data, at+16, 41)
                    return replace_pool_string(data, 8, '1.8.2', '1.3.0')
        pos += length
    raise ValueError('versionCode missing')

def build(base, output, java, tools, platform):
    from native_build import compile_picker,declare_picker
    if hashlib.sha256(base.read_bytes()).hexdigest() not in (SHELL_HASH, BASE_HASH):
        raise ValueError('Expected the verified Android shell inputs or the original JM2Clean r7 APK')
    with zipfile.ZipFile(base) as src:
        bundle = make_bundle(src.read('assets/index.android.bundle').decode())
        with tempfile.TemporaryDirectory() as temp:
            script = Path(temp) / 'index.js'
            script.write_text(bundle,encoding='utf-8')
            subprocess.run(['node','--check',str(script)],check=True)
        with zipfile.ZipFile(output,'w') as dst:
            for info in src.infolist():
                name = info.filename
                if re.fullmatch(r'META-INF/[^/]+\.(SF|RSA|MF|DSA|EC)',name,re.I):
                    continue
                if name.startswith('lib/') and not name.startswith('lib/arm64-v8a/'):
                    continue
                content = src.read(info)
                if name == 'build-inputs/AndroidManifest.axml':
                    info = copy(info)
                    info.filename = name = 'AndroidManifest.xml'
                if name == 'assets/index.android.bundle':
                    content = bundle.encode()
                elif name == 'AndroidManifest.xml':
                    content = declare_picker(update_version(content))
                elif name == 'resources.arsc':
                    content = replace_pool_string(content, 12, 'JM2Clean', 'JM洁净版')
                dst.writestr(info,content)
            dst.writestr('classes3.dex',compile_picker(java,tools,platform),compress_type=zipfile.ZIP_DEFLATED)
if __name__ == '__main__':
    args=argparse.ArgumentParser()
    args.add_argument('output',type=Path)
    args.add_argument('--base',type=Path,default=DEFAULT_BASE)
    args.add_argument('--java',default='java')
    args.add_argument('--tools',type=Path,required=True)
    args.add_argument('--platform',type=Path,required=True)
    values=args.parse_args()
    build(values.base,values.output,values.java,values.tools,values.platform)
