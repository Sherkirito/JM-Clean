__d(function(g, r, i, a, m, e, d) {
    var t = r(d[0]);
    Object.defineProperty(e, "__esModule", {
        value: !0
    }), e.default = void 0, t(r(d[1]));
    var o = t(r(d[2])), l = t(r(d[3])), u = t(r(d[4])), s = t(r(d[5])), c = t(r(d[6])), f = C(r(d[7])), p = r(d[8]), h = t(r(d[9])), y = t(r(d[10])), w = C(r(d[11])), b = t(r(d[12])), v = r(d[13]), _ = r(d[14]), S = t(r(d[15])), B = t(r(d[16])), x = C(r(d[17]));
    function V(_0x5c043e) {
        if ("function" != typeof WeakMap) return null;
        var _0x396f92 = new WeakMap, _0x3e2680 = new WeakMap;
        return (V = function(_0x1aff3e) {
            return _0x1aff3e ? _0x3e2680 : _0x396f92;
        })(_0x5c043e);
    }
    function C(_0xb753e6, _0x35005b) {
        for (var _0xf51afd = "5|1|4|3|6|2|0".split("|"), _0x31db25 = 0; ;) {
            switch (_0xf51afd[_0x31db25++]) {
              case "0":
                return _0x2f3578.default = _0xb753e6, _0x23d4a1 && _0x23d4a1.set(_0xb753e6, _0x2f3578), 
                _0x2f3578;

              case "1":
                if (null === _0xb753e6 || "object" != typeof _0xb753e6 && "function" != typeof _0xb753e6) return {
                    default: _0xb753e6
                };
                continue;

              case "2":
                for (var _0x4e06c0 in _0xb753e6) if ("default" !== _0x4e06c0 && Object.prototype.hasOwnProperty.call(_0xb753e6, _0x4e06c0)) {
                    var _0x539d59 = _0x5774ff ? Object.getOwnPropertyDescriptor(_0xb753e6, _0x4e06c0) : null;
                    _0x539d59 && (_0x539d59.get || _0x539d59.set) ? Object.defineProperty(_0x2f3578, _0x4e06c0, _0x539d59) : _0x2f3578[_0x4e06c0] = _0xb753e6[_0x4e06c0];
                }
                continue;

              case "3":
                if (_0x23d4a1 && _0x23d4a1.has(_0xb753e6)) return _0x23d4a1.get(_0xb753e6);
                continue;

              case "4":
                var _0x23d4a1 = V(_0x35005b);
                continue;

              case "5":
                if (!_0x35005b && _0xb753e6 && _0xb753e6.__esModule) return _0xb753e6;
                continue;

              case "6":
                var _0x2f3578 = {}, _0x5774ff = Object.defineProperty && Object.getOwnPropertyDescriptor;
                continue;
            }
            break;
        }
    }
    const history = r(d[18]);
    // 操作栏按书号挂载。即使切换了详情页，旧弹窗也不能重置另一本书。
    class ReadBar extends f.Component {
        constructor(props) {
            super(props);
            this.state = { ready: false, resetting: history.isResetting(props.bookKey) };
            this.revision = 0;
        }
        componentDidMount() {
            this.live = true;
            this.offHistory = history.subscribe((_, book) => {
                if (!book || book === this.props.bookKey) this.load();
            });
            this.offReset = history.subscribeReset((book, busy, success) => {
                if (book !== this.props.bookKey) return;
                ++this.revision;
                this.dialog = null;
                if (busy) {
                    this.setState({ resetting: true });
                } else if (success) {
                    this.setState({ ready: true, resetting: false, latest: null, hasProgress: false, error: false });
                    const { navigation, historyChapter } = this.props;
                    // 导航栈退出期间可能不能再写参数，不能把已提交的重置误报为失败。
                    if (historyChapter && navigation && navigation.setParams) {
                        try { navigation.setParams({ historyChapter: undefined }); } catch (_) {}
                    }
                } else {
                    this.setState({ resetting: false });
                    if (!this.state.ready) this.load();
                }
            });
            this.load();
        }
        componentWillUnmount() {
            this.live = false;
            this.offHistory();
            this.offReset();
        }
        async load() {
            const { bookKey, historyChapter } = this.props;
            if (history.isResetting(bookKey)) return;
            const revision = ++this.revision;
            try {
                const [raw, stored, episode] = await Promise.all([
                    p.AsyncStorage.getItem("series_history_" + bookKey),
                    p.AsyncStorage.getItem("series_latest_view_" + bookKey),
                    p.AsyncStorage.getItem("last_viewed_chapter_" + bookKey)
                ]);
                let marks;
                try { marks = JSON.parse(raw); } catch (_) {}
                const visited = marks && Array.isArray(marks[0]) && marks[0].length > 0;
                // 本机记录的路由可能长时间留在导航栈中，只信任仍存在的索引。
                const latest = /^[1-9]\d{0,20}$/.test(stored) ? stored : historyChapter ? await history.latestChapter(bookKey) : null;
                if (this.live && revision === this.revision) {
                    this.setState({ ready: true, error: false, latest, hasProgress: !!(latest || visited || episode) });
                }
            } catch (_) {
                if (this.live && revision === this.revision) {
                    this.setState({ ready: true, error: true, latest: null, hasProgress: false });
                }
            }
        }
        confirmReset() {
            const { bookKey, data } = this.props;
            if (!this.live || this.dialog || !this.state.hasProgress || history.isResetting(bookKey)) return;
            const dialog = this.dialog = {};
            const dismiss = () => { if (this.dialog === dialog) this.dialog = null; };
            const confirm = async () => {
                if (!this.live || this.dialog !== dialog) return;
                dismiss();
                const chapters = Array.isArray(data.series) ? data.series.map(row => row && row.id) : [];
                // 旧版安卓桥在弹窗关闭后可能等到下一次触摸才送出存储或界面更新。
                // 只在重置期间保持桥接事件，最后一次回调送出结果后即停止。
                let finished = false;
                const pulse = setInterval(() => {
                    if (finished) clearInterval(pulse);
                }, 64);
                try {
                    await history.resetBook(bookKey, chapters, data.id);
                } catch (_) {
                    p.Alert.alert("重置失败", "无法重置本书的阅读进度，请重试。");
                    return;
                } finally {
                    finished = true;
                }
                p.ToastAndroid.show("已重置本书阅读进度", p.ToastAndroid.SHORT);
            };
            p.Alert.alert("重置进度", "将清除本书所有章节的阅读进度、已读标记和本机观看记录。\n\n收藏和已下载的内容会保留。", [
                { text: "取消", style: "cancel", onPress: dismiss },
                { text: "确认重置", onPress: confirm }
            ], { cancelable: true, onDismiss: dismiss });
        }
        render() {
            const { data, bookKey, historyChapter, openLocalChapter, handleModal } = this.props;
            const { ready, resetting, error, latest, hasProgress } = this.state;
            const series = Array.isArray(data.series) ? data.series : [];
            const local = data.offline ? series.filter(row => ["ready", "locked"].includes(row.localRow.state)) : null;
            const resume = latest && (!local || local.some(row => String(row.id) === String(latest)));
            const title = !ready ? "正在读取进度" : error ? "读取进度失败，点此重试" : resume ? "继续阅读" :
                local && !local.length ? "查看下载" : "开始阅读";
            const disabled = !ready || resetting;
            const read = () => {
                if (!this.live || disabled || history.isResetting(bookKey) || latest !== this.state.latest) return;
                if (error) return this.load();
                if (local) {
                    const item = local.find(row => String(row.id) === String(latest)) || local[0] || series[0];
                    openLocalChapter(item, false);
                    return;
                }
                if (data.is_aids && !data.purchased) return handleModal();
                const first = series.find(row => Number(row.sort || row.episode) === 1) || series[0];
                const params = { id: latest || (first && first.id) || data.id };
                if (historyChapter && resume) params.fromHistory = true;
                w.navigate("Chapter", params);
            };
            const button = (label, onPress, style) => f.default.createElement(p.TouchableOpacity, {
                accessibilityRole: "button", accessibilityLabel: label, disabled, onPress, style
            }, f.default.createElement(p.Text, { style: I.readButton }, label));
            return f.default.createElement(p.View, { style: I.readBar },
                button(title, read, I.readAction),
                (hasProgress || resetting) && button(resetting ? "正在重置" : "重置进度", () => this.confirmReset(), [I.readAction, I.readDivider]));
        }
    }
    var k = function(_0x1dfeea) {
        (0, u.default)(_0x307838, _0x1dfeea);
        var _0x33f9a0, _0x506c28, _0x538512 = (_0x33f9a0 = _0x307838, _0x506c28 = function() {
            if ("undefined" == typeof Reflect || !Reflect.construct) return !1;
            if (Reflect.construct.sham) return !1;
            if ("function" == typeof Proxy) return !0;
            try {
                return Boolean.prototype.valueOf.call(Reflect.construct(Boolean, [], function() {})), 
                !0;
            } catch (_0x32570b) {
                return !1;
            }
        }(), function() {
            var _0x14a20c, _0x5811e9 = (0, c.default)(_0x33f9a0);
            if (_0x506c28) {
                var _0x2186a1 = (0, c.default)(this).constructor;
                _0x14a20c = Reflect.construct(_0x5811e9, arguments, _0x2186a1);
            } else _0x14a20c = _0x5811e9.apply(this, arguments);
            return (0, s.default)(this, _0x14a20c);
        });
        function _0x307838() {
            var _0x1cd02e;
            (0, o.default)(this, _0x307838);
            for (var _0x41f3ec = arguments.length, _0x1f74d5 = new Array(_0x41f3ec), _0x178ff0 = 0; _0x178ff0 < _0x41f3ec; _0x178ff0++) _0x1f74d5[_0x178ff0] = arguments[_0x178ff0];
            return (_0x1cd02e = _0x538512.call.apply(_0x538512, [ this ].concat(_0x1f74d5))).state = {
                modalVisible: !1
            }, _0x1cd02e.handleModal = function() {
                _0x1cd02e.props.handleModal();
            }, _0x1cd02e.coinBuyComics = function() {
                var _0x54ab78 = _0x1cd02e.props.data;
                B.default.fetchPost(x.API_COIN_BUY_COMICS, {
                    id: _0x54ab78.id
                }, function(_0x3fa757) {
                    var _0x4124d7 = _0x3fa757.data.msg, _0x58b66c = {
                        duration: 3e3,
                        style: {
                            padding: 0,
                            zIndex: 9999
                        },
                        textStyle: {
                            fontSize: 16
                        },
                        type: "fail" === _0x3fa757.data.status ? "danger" : "success"
                    };
                    "fail" === _0x3fa757.data.status && _0x1cd02e.toast.show(_0x4124d7, _0x58b66c), 
                    "ok" === _0x3fa757.data.status && (_0x1cd02e.setState({
                        modalVisible: !_0x1cd02e.state.modalVisible
                    }), g.toastTop.show(_0x4124d7, _0x58b66c), setTimeout(function() {
                        return _0x1cd02e.props.refreshData();
                    }, 1e3));
                });
            }, _0x1cd02e;
        }
        return (0, l.default)(_0x307838, [ {
            key: "render",
            value: function() {
                var _0x12ebf6 = this.props, _0x37adca = _0x12ebf6.data, _0x10989d = _0x12ebf6.preview_image, _0x4f7b15 = _0x12ebf6.Setting, _0xd00240 = _0x12ebf6.backgroundHeight;
                const bookKey = String(Number(_0x37adca.series_id) > 0 ? _0x37adca.series_id : _0x37adca.id);
                const bar = f.default.createElement(ReadBar, Object.assign({}, this.props, { key: bookKey, bookKey }));
                return this.props.splitPane ? f.default.createElement(p.View, {
                    style: {
                        flex: 1,
                        backgroundColor: "1" === g.darkMode ? "#181818" : "#232323",
                        justifyContent: "space-between"
                    }
                }, f.default.createElement(p.View, {
                    style: I.linearGradientTop
                }, f.default.createElement(r(d[19]).Controls, {}), _0x4f7b15 && _0x4f7b15.info && _0x4f7b15.info.main_web_host && f.default.createElement(p.TouchableOpacity, {
                    style: I.iconButton,
                    onPress: function() {
                        b.default.open({
                            title: _0x37adca.name,
                            url: "https://" + _0x4f7b15.info.main_web_host + "/album/" + _0x37adca.id
                        });
                    }
                }, f.default.createElement(h.default, {
                    name: "share-alt",
                    size: 24,
                    color: "white"
                }))), f.default.createElement(p.ScrollView, {
                    style: {
                        flex: 1
                    },
                    contentContainerStyle: {
                        paddingHorizontal: 16,
                        paddingBottom: 14,
                        alignItems: "center"
                    }
                }, _0x10989d ? f.default.createElement(p.Image, {
                    source: {
                        uri: _0x10989d
                    },
                    resizeMode: "cover",
                    style: {
                        width: "74%",
                        maxWidth: 220,
                        aspectRatio: .75,
                        borderRadius: 8,
                        marginBottom: 14,
                        backgroundColor: "#333"
                    }
                }) : null, f.default.createElement(p.View, {
                    style: {
                        width: "100%"
                    }
                }, _0x37adca.is_aids && f.default.createElement(p.Text, {
                    style: I.title,
                    numberOfLines: 1
                }, (0, v.lang)("[禁漫去碼]")), f.default.createElement(p.Text, {
                    style: [ I.title, {
                        fontSize: 16
                    } ],
                    numberOfLines: 3
                }, _0x37adca.name), f.default.createElement(p.View, {
                    style: I.authorContainer
                }, f.default.createElement(p.Text, {
                    style: I.author
                }, _0x37adca.author)))), bar) : f.default.createElement(p.ImageBackground, {
                    style: [ I.imageBackground, {
                        height: _0xd00240
                    } ],
                    source: _0x10989d?{uri:_0x10989d}:undefined
                }, f.default.createElement(S.default, {
                    style: I.linearGradientTop,
                    colors: [ "rgba(0, 0, 0, 0.8)", "rgba(35, 35, 35, 0)" ]
                }, f.default.createElement(r(d[19]).Controls, {}), _0x4f7b15 && _0x4f7b15.info && _0x4f7b15.info.main_web_host && f.default.createElement(p.TouchableOpacity, {
                    style: I.iconButton,
                    onPress: function() {
                        b.default.open({
                            title: _0x37adca.name,
                            url: "https://" + _0x4f7b15.info.main_web_host + "/album/" + _0x37adca.id
                        });
                    }
                }, f.default.createElement(h.default, {
                    name: "share-alt",
                    size: 24,
                    color: "white"
                }))), f.default.createElement(p.View, {
                    style: {
                        width: "100%",
                        height: .7 * _0xd00240
                    }
                }, f.default.createElement(S.default, {
                    style: I.linearGradientBottom,
                    colors: [ "rgba(35, 35, 35, 0)", "rgba(0, 0, 0, 0.6)", "rgba(0, 0, 0, 1)" ]
                }, f.default.createElement(p.View, {
                    style: I.infoContainer
                }, _0x37adca.is_aids && f.default.createElement(p.Text, {
                    style: I.title,
                    numberOfLines: 1
                }, (0, v.lang)("[禁漫去碼]")), f.default.createElement(p.Text, {
                    style: I.title,
                    numberOfLines: 2
                }, _0x37adca.name), f.default.createElement(p.View, {
                    style: I.authorContainer
                }, f.default.createElement(p.Text, {
                    style: I.author
                }, _0x37adca.author))), bar)));
            }
        } ]), _0x307838;
    }(f.Component), I = p.StyleSheet.create({
        imageBackground: {
            width: "100%",
            justifyContent: "space-between"
        },
        modalContainer: {
            paddingVertical: 10,
            backgroundColor: "white",
            alignItems: "center"
        },
        modalTitle: {
            color: _.colors.secondary,
            fontWeight: "bold",
            fontSize: 24,
            marginVertical: 10
        },
        coinInfo: {
            flexDirection: "row",
            marginVertical: 5
        },
        coinImage: {
            width: 15,
            height: 15,
            alignSelf: "center",
            marginRight: 5
        },
        modalText: {
            marginVertical: 5
        },
        modalSubText: {
            color: _.colors.tertiary,
            fontSize: 11,
            marginBottom: 20
        },
        confirmButton: {
            paddingVertical: 10,
            paddingHorizontal: 20,
            backgroundColor: _.colors.secondary,
            marginVertical: 5,
            borderRadius: 5
        },
        confirmButtonText: {
            color: "white"
        },
        cancelButton: {
            paddingVertical: 10,
            paddingHorizontal: 20,
            color: _.colors.tertiary,
            borderRadius: 5
        },
        linearGradientTop: {
            width: "100%",
            padding: 10,
            flexDirection: "row",
            justifyContent: "space-between"
        },
        iconButton: {
            margin: 5
        },
        linearGradientBottom: {
            height: "100%",
            justifyContent: "flex-end"
        },
        infoContainer: {
            paddingHorizontal: 20,
            marginVertical: 10
        },
        title: {
            color: "white",
            marginBottom: 10,
            fontSize: 15,
            fontWeight: "bold"
        },
        authorContainer: {
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "baseline"
        },
        author: {
            color: _.colors.secondary,
            fontSize: 13
        },
        readBar:{flexDirection:'row',backgroundColor:_.colors.secondary},
        readAction:{flex:1,minHeight:48,alignItems:'center',justifyContent:'center'},
        readDivider:{borderLeftWidth:1,borderLeftColor:'rgba(0,0,0,0.32)'},
        readButton: {
            fontSize: 16,
            fontWeight: "bold",
            color: "#28221B",
            textAlign: "center",
            paddingVertical: 15
        }
    }), E = k;
    e.default = E;
}, 2106, [ 1, 440, 155, 156, 157, 159, 162, 55, 2, 810, 718, 825, 2062, 651, 729, 1636, 648, 650, 2161, 2180 ]);
