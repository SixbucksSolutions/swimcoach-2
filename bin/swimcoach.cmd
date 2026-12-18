@echo off
rem Runs swimcoach 2.0's command with Node, from any folder: agents run this file by its path.
node "%~dp0..\command\main.ts" %*
