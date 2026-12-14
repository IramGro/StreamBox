'use strict';

if (process.platform == 'win32')
    process.env['VLC_PLUGIN_PATH'] = require('path').join(__dirname, 'node_modules/wcjs-prebuilt/bin/plugins');


    const electron = require('electron')
    const app = electron.app
    const BrowserWindow = electron.BrowserWindow
    const url = require('url')
    const path = require('path')



//var app = require('app');  // Module to control application life.
//var BrowserWindow = require('browser-window');  // Module to create native browser window.
 
var mainWindow = null;
 
 
// This method will be called when Electron has done everything
// initialization and ready for creating browser windows.
app.on('ready', function() {
 
  // Create the browser window.
  // mainWindow = new BrowserWindow({width: 800, height: 600});
  var iconPath = path.join(__dirname, 'favicon.ico');

  mainWindow = new BrowserWindow({
    title: "IPTV Smarters Pro",
    icon: iconPath,
    width: 800,
    height: 600,
    frame: false,
    fullscreen: true,
    minWidth:800,
    minHeight:600,
  });

 
  // and load the index.html of the app.
  // mainWindow.loadUrl('file://' + __dirname + '/index.html');
  mainWindow.loadURL(url.format({
    pathname: path.join(__dirname, 'index.html'),
    protocol: 'file:',
    slashes: true
  }))
 
  // mainWindow.openDevTools({detach: true}); 
 
  // Emitted when the window is closed.
  mainWindow.on('closed', function() {
    mainWindow = null;
  });
 
});
// app.commandLine.appendSwitch('--enable-features', 'OverlayScrollbar')
