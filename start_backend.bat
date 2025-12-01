@echo off
echo Installing Python dependencies...
pip install -r requirements.txt
echo.
echo Starting CAN WebSocket Server...
python backend_server.py
pause
