#!/usr/bin/env node
// Resolve the checked-out or locally installed package through the skill symlink.
// Keep cwd unchanged so user-supplied relative paths keep their usual meaning.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const here = path.dirname(fs.realpathSync(__filename));
require(path.resolve(here, '../../../bin/spriteproof'));
