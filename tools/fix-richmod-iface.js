'use strict';
const fs = require('fs');
const path = require('path');

const scriptPath = 'D:\\RichLauncher_Base_130\\tools\\build-richmod-bytecode.js';
let code = fs.readFileSync(scriptPath, 'utf8');

code = code.replace(
  "const cw = new ClassWriter('dev/richlauncher/richmod/RichModClient');",
  "const cw = new ClassWriter('dev/richlauncher/richmod/RichModClient', 'java/lang/Object', ['net/fabricmc/api/ClientModInitializer']);"
);

fs.writeFileSync(scriptPath, code, 'utf8');