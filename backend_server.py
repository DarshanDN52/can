import asyncio
import json
import websockets
from PCANBasic import *
from datetime import datetime

class CANWebSocketServer:
    def __init__(self, host='localhost', port=8765):
        self.host = host
        self.port = port
        self.pcan = PCANBasic()
        self.channel = None
        self.baudrate = None
        self.clients = set()
        self.running = False
        self.can_initialized = False
        self.last_message_time = {}
        self.message_counts = {}
        
    def initialize_can(self, channel, baudrate):
        """Initialize the PCAN interface"""
        if self.can_initialized:
            return {'success': False, 'message': 'CAN interface already initialized'}
        
        self.channel = channel
        self.baudrate = baudrate
        # Convert hex string to integer if needed
        if isinstance(channel, str) and channel.startswith('0x'):
            channel = int(channel, 16)
        if isinstance(baudrate, str) and baudrate.startswith('0x'):
            baudrate = int(baudrate, 16)
            
        result = self.pcan.Initialize(channel, baudrate)
        if result != PCAN_ERROR_OK:
            error_text = self.pcan.GetErrorText(result)[1].decode('utf-8')
            print(f"CAN Initialization failed: {error_text}")
            return {'success': False, 'message': f'Initialization failed: {error_text}'}
        print("CAN interface initialized successfully")
        self.can_initialized = True
        return {'success': True, 'message': 'CAN interface initialized successfully'}
    
    def uninitialize_can(self):
        """Uninitialize the PCAN interface"""
        if not self.can_initialized:
            return {'success': False, 'message': 'CAN interface not initialized'}
        
        self.pcan.Uninitialize(self.channel)
        self.can_initialized = False
        self.channel = None
        self.baudrate = None
        print("CAN interface uninitialized")
        return {'success': True, 'message': 'CAN interface uninitialized successfully'}
    
    def read_can_message(self):
        """Read a CAN message from the bus"""
        if not self.can_initialized:
            return None, PCAN_ERROR_NOVIRTUAL
            
        result = self.pcan.Read(self.channel)
        if result[0] == PCAN_ERROR_OK:
            msg = result[1]
            timestamp = result[2]
            now = datetime.now()
            
            msg_id = hex(msg.ID)
            
            # Calculate cycle time
            cycle_time = 0
            if msg_id in self.last_message_time:
                cycle_time = (now - self.last_message_time[msg_id]).total_seconds() * 1000  # in ms
            self.last_message_time[msg_id] = now
            
            # Increment message count
            self.message_counts[msg_id] = self.message_counts.get(msg_id, 0) + 1
            
            # Convert message to JSON format
            data = {
                'timestamp': now.isoformat(),
                'id': msg_id,
                'type': 'STD' if msg.MSGTYPE & PCAN_MESSAGE_EXTENDED == 0 else 'EXT',
                'dlc': msg.LEN,
                'data': [msg.DATA[i] for i in range(msg.LEN)],
                'cycle_time': cycle_time,
                'count': self.message_counts[msg_id]
            }
            return data, PCAN_ERROR_OK
        else:
            return None, result[0]

    async def can_reader(self):
        """Continuously read CAN messages and broadcast to all clients"""
        print("CAN reader task started.")
        while self.running:
            status = PCAN_ERROR_OK
            while self.can_initialized and not (status & PCAN_ERROR_QRCVEMPTY):
                message, status = self.read_can_message()

                if status not in [PCAN_ERROR_OK, PCAN_ERROR_QRCVEMPTY]:
                    error_text = self.pcan.GetErrorText(status)[1].decode('utf-8', errors='ignore')
                    print(f"PCAN Read Error: {error_text} (Code: {hex(status)})")

                if status == PCAN_ERROR_ILLOPERATION:
                    break

                if message and self.clients:
                    print(f"Broadcasting message: {message['id']}")
                    message_json = json.dumps(message)
                    # Use asyncio.gather to send to all clients concurrently
                    tasks = [self.send_to_client(client, message_json) for client in self.clients]
                    await asyncio.gather(*tasks)
            
            await asyncio.sleep(0.01)  # 10ms delay between buffer checks)

    async def send_to_client(self, client, message_json):
        """Send a message to a single client, handling potential disconnection."""
        try:
            await client.send(message_json)
        except websockets.exceptions.ConnectionClosed:
            # The client will be removed in the main handle_client loop
            pass
    
    async def handle_client(self, websocket, path):
        """Handle WebSocket client connections"""
        self.clients.add(websocket)
        print(f"Client connected. Total clients: {len(self.clients)}")
        
        try:
            async for message in websocket:
                # Handle incoming messages from client
                try:
                    data = json.loads(message)
                    if data.get('type') == 'send_can':
                        if not self.can_initialized:
                            response = {
                                'type': 'send_response',
                                'success': False,
                                'message': 'CAN interface not initialized'
                            }
                            await websocket.send(json.dumps(response))
                        else:
                            can_msg = TPCANMsg()
                            can_msg.ID = int(data['id'], 16)
                            
                            can_msg.MSGTYPE = PCAN_MESSAGE_STANDARD
                            if 'extended' in data and data['extended']:
                                can_msg.MSGTYPE = PCAN_MESSAGE_EXTENDED

                            if 'rtr' in data and data['rtr']:
                                can_msg.MSGTYPE |= PCAN_MESSAGE_RTR
                                can_msg.LEN = 0
                            else:
                                can_msg.LEN = data['dlc']
                                for i in range(can_msg.LEN):
                                    can_msg.DATA[i] = data['data'][i]
                            
                            result = self.pcan.Write(self.channel, can_msg)
                            response = {
                                'type': 'send_response',
                                'success': result == PCAN_ERROR_OK
                            }
                            await websocket.send(json.dumps(response))
                    
                    elif data.get('type') == 'initialize':
                        # Initialize CAN interface
                        try:
                            channel_str = data['channel']
                            baudrate_str = data['baudrate']
                            
                            # Convert channel and baudrate from hex strings to integers
                            if isinstance(channel_str, str) and channel_str.startswith('0x'):
                                channel = int(channel_str, 16)
                            else:
                                channel = int(channel_str)
                                
                            if isinstance(baudrate_str, str) and baudrate_str.startswith('0x'):
                                baudrate = int(baudrate_str, 16)
                            else:
                                baudrate = int(baudrate_str)
                            
                            result = self.initialize_can(channel, baudrate)
                            response = {
                                'type': 'initialize_response',
                                'success': result['success'],
                                'message': result['message']
                            }
                            await websocket.send(json.dumps(response))
                        except ValueError as e:
                            response = {
                                'type': 'initialize_response',
                                'success': False,
                                'message': f'Invalid channel or baudrate format: {str(e)}'
                            }
                            await websocket.send(json.dumps(response))
                        except Exception as e:
                            response = {
                                'type': 'initialize_response',
                                'success': False,
                                'message': f'Error initializing CAN: {str(e)}'
                            }
                            await websocket.send(json.dumps(response))
                    
                    elif data.get('type') == 'uninitialize':
                        # Uninitialize CAN interface
                        result = self.uninitialize_can()
                        response = {
                            'type': 'uninitialize_response',
                            'success': result['success'],
                            'message': result['message']
                        }
                        await websocket.send(json.dumps(response))
                    
                    elif data.get('type') == 'get_status':
                        # Get CAN status
                        response = {
                            'type': 'status_response',
                            'initialized': self.can_initialized,
                            'channel': hex(self.channel) if self.channel else None,
                            'baudrate': hex(self.baudrate) if self.baudrate else None
                        }
                        await websocket.send(json.dumps(response))
                
                except json.JSONDecodeError:
                    print("Invalid JSON received")
        except websockets.exceptions.ConnectionClosed:
            pass
        finally:
            self.clients.remove(websocket)
            print(f"Client disconnected. Total clients: {len(self.clients)}")
    
    async def start(self):
        """Start the WebSocket server"""
        self.running = True
        
        # Start CAN reader task
        can_task = asyncio.create_task(self.can_reader())
        
        # Start WebSocket server
        async with websockets.serve(self.handle_client, self.host, self.port):
            print(f"WebSocket server started on ws://{self.host}:{self.port}")
            await asyncio.Future()  # Run forever
    
    def stop(self):
        """Stop the server"""
        self.running = False
        if self.can_initialized:
            self.uninitialize_can()

def main():
    server = CANWebSocketServer()
    try:
        asyncio.run(server.start())
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.stop()

if __name__ == "__main__":
    main()
