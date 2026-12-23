// Each phrase maps to one action. Keep unrecognized clauses intact for the model.
const keys = {
  "new tab": "primary+t",
  "open a new tab": "primary+t",
  "open new tab": "primary+t",
  "next tab": "ctrl+tab",
  "previous tab": "ctrl+shift+tab",
  "last tab": "primary+9",
  "reopen closed tab": "primary+shift+t",
  "reopen the last tab": "primary+shift+t",
  "reopen the closed tab": "primary+shift+t",
  "reopen the last closed tab": "primary+shift+t",
  "reopen my closed tab": "primary+shift+t",
  "restore the closed tab": "primary+shift+t",
  "restore closed tab": "primary+shift+t",
  "bring back the closed tab": "primary+shift+t",
  "open the closed tab again": "primary+shift+t",
  "open the last closed tab": "primary+shift+t",
  "address bar": "primary+l",
  "select the address bar": "primary+l",
  "focus the address bar": "primary+l",
  "find on page": "primary+f",
  "find on this page": "primary+f",
  "zoom in": "primary+=",
  "zoom out": "primary+-",
  "reset zoom": "primary+0",
  "actual size": "primary+0",
  "page down": "pagedown",
  "page up": "pageup",
  "select all": "primary+a",
  "copy selection": "primary+c",
  "copy the selection": "primary+c",
  "copy selected text": "primary+c",
  "bold the selection": "primary+b",
  "bold selected text": "primary+b",
  "italicize the selection": "primary+i",
  "italicize selected text": "primary+i",
  "underline the selection": "primary+u",
  "underline selected text": "primary+u",
  save: "primary+s",
  "save this": "primary+s",
  "save the file": "primary+s",
  "save as": "primary+shift+s",
  undo: "primary+z",
  "undo that": "primary+z",
  redo: "primary+y",
  paste: "primary+v",
  "paste it": "primary+v",
  "paste here": "primary+v",
  copy: "primary+c",
  "copy it": "primary+c",
  "copy this": "primary+c",
  cut: "primary+x",
  "cut it": "primary+x",
  print: "primary+p",
  "print this": "primary+p",
  "print this page": "primary+p",
  refresh: "f5",
  reload: "f5",
  "refresh the page": "f5",
  "reload the page": "f5",
  "refresh this page": "f5",
  "full screen": "f11",
  "go full screen": "f11",
  "exit full screen": "f11",
  "toggle full screen": "f11",
  "new window": "primary+n",
  "open a new window": "primary+n",
  "new incognito window": "primary+shift+n",
  "new private window": "primary+shift+n",
  "open incognito": "primary+shift+n",
  "open incognito window": "primary+shift+n",
  "open a private window": "primary+shift+n",
  "open private window": "primary+shift+n",
  incognito: "primary+shift+n",
  "open new window": "primary+n",
  "open downloads": "primary+j",
  "show downloads": "primary+j",
  "open history": "primary+h",
  "show history": "primary+h",
  find: "primary+f",
  "rename this": "f2",
  "rename it": "f2",
  "rename the file": "f2",
  "rename this file": "f2",
};
// Windows-only chords for the desktop itself.
const windowsKeys = {
  "show desktop": "meta+d",
  "show the desktop": "meta+d",
  "go to desktop": "meta+d",
  "minimize all": "meta+m",
  "minimize everything": "meta+m",
  "minimize all windows": "meta+m",
  "open task manager": "ctrl+shift+escape",
  "task manager": "ctrl+shift+escape",
  "clipboard history": "meta+v",
  "open clipboard history": "meta+v",
  "show clipboard history": "meta+v",
  "emoji panel": "meta+.",
  "open emoji panel": "meta+.",
  "open emojis": "meta+.",
  snip: "meta+shift+s",
  "snipping tool": "meta+shift+s",
  "take a snip": "meta+shift+s",
  "snip the screen": "meta+shift+s",
  "open file explorer": "meta+e",
  "open explorer": "meta+e",
  "open windows settings": "meta+i",
  "open quick settings": "meta+a",
  "open notifications": "meta+n",
  "snap left": "meta+left",
  "snap right": "meta+right",
  "maximize this window": "meta+up",
  "maximize the window": "meta+up",
  "maximize window": "meta+up",
  "open start menu": "primary+escape",
  "open the start menu": "primary+escape",
  "start menu": "primary+escape",
  "open start": "primary+escape",
  "open action center": "meta+a",
  "action center": "meta+a",
  "quick settings": "meta+a",
  "open notification center": "meta+n",
  "notification center": "meta+n",
  "show notifications": "meta+n",
  "open clipboard": "meta+v",
  "open emoji": "meta+.",
  "emoji panel": "meta+.",
  "open task view": "meta+tab",
  "task view": "meta+tab",
  "show all windows": "meta+tab",
  "new desktop": "primary+meta+d",
  "open run": "meta+r",
  "open the run box": "meta+r",
  "open search": "meta+s",
  "windows search": "meta+s",
  "open widgets": "meta+w",
  "project screen": "meta+p",
  "open project": "meta+p",
  "open cast": "meta+k",
  "open voice typing": "meta+h",
};
const navigation = {
  "go back": ["primary+[", "alt+left"],
  "go forward": ["primary+]", "alt+right"],
  "switch apps": ["primary+tab", "alt+tab"],
  "switch window": ["primary+`", "alt+tab"],
  "switch windows": ["primary+`", "alt+tab"],
  "next window": ["primary+`", "alt+tab"],
  "scroll to the top": ["primary+up", "ctrl+home"],
  "scroll to the bottom": ["primary+down", "ctrl+end"],
  "go to the top": ["primary+up", "ctrl+home"],
  "go to the bottom": ["primary+down", "ctrl+end"],
  "scroll to top": ["primary+up", "ctrl+home"],
  "scroll to bottom": ["primary+down", "ctrl+end"],
  "scroll to the end": ["primary+down", "ctrl+end"],
  "go to the top of the page": ["primary+up", "ctrl+home"],
  "go to the bottom of the page": ["primary+down", "ctrl+end"],
  "scroll all the way up": ["primary+up", "ctrl+home"],
  "scroll all the way down": ["primary+down", "ctrl+end"],
  "start of line": ["primary+left", "home"],
  "end of line": ["primary+right", "end"],
  "select to the start of the line": ["primary+shift+left", "shift+home"],
  "select to the end of the line": ["primary+shift+right", "shift+end"],
  "select previous word": ["alt+shift+left", "ctrl+shift+left"],
  "select next word": ["alt+shift+right", "ctrl+shift+right"],
};
const press = (text) => ({ action: "press", text });
function shortcut(text, platform) {
  if (Object.hasOwn(navigation, text))
    return press(navigation[text][platform === "darwin" ? 0 : 1]);
  if (Object.hasOwn(keys, text)) return press(keys[text]);
  if (platform === "win32" && Object.hasOwn(windowsKeys, text))
    return press(windowsKeys[text]);
  const relative =
    /^(?:go|switch) to (?:the )?((?:next|previous|last) tab)$/.exec(text);
  if (relative) return press(keys[relative[1]]);
  const tab = /^(?:go to |switch to )?tab ([1-9])$/.exec(text);
  if (tab) return press("primary+" + tab[1]);
  const arrow = /^press (?:the )?(left|right|up|down) arrow(?: key)?$/.exec(
    text,
  );
  if (arrow) return press(arrow[1]);
  const scroll =
    /^scroll (up|down)(?: (a (?:little(?: bit)?|bit)(?: more)?|more|again|\d+))?$/.exec(
      text,
    );
  if (scroll) {
    const [, direction, amount] = scroll;
    const dy = amount?.startsWith("a ")
      ? 200
      : !amount || amount === "more" || amount === "again"
        ? 600
        : Number(amount);
    return { action: "scroll", dy: direction === "up" ? -dy : dy };
  }
  if (/^(?:right|double)[ -]click$/.test(text))
    return {
      action: text.startsWith("right") ? "right_click" : "double_click",
    };
  if (/^(?:take a |copy a )?screenshot$/.test(text))
    return { action: "copy_region", x: 0, y: 0, w: 1000, h: 1000 };
}
module.exports = { shortcut };
