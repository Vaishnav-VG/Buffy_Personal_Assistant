@echo off
cd /d "%~dp0"
where pythonw >nul 2>nul && (start "" pythonw server.py) || (where py >nul 2>nul && (start "" py server.py) || python server.py)
