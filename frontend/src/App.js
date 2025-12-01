import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import './App.css';
import MultiTireChart from './components/MultiTireChart';
import SingleTireChart from './components/SingleTireChart';


const PCAN_HANDLES = [
  { value: '0x51', label: 'PCAN_USBBUS1 (0x51)' },
  { value: '0x52', label: 'PCAN_USBBUS2 (0x52)' },
  { value: '0x53', label: 'PCAN_USBBUS3 (0x53)' },
  { value: '0x54', label: 'PCAN_USBBUS4 (0x54)' },
  { value: '0x41', label: 'PCAN_PCIBUS1 (0x41)' },
  { value: '0x42', label: 'PCAN_PCIBUS2 (0x42)' }
];

const BAUD_RATES = [
  { value: '0x001C', label: '1 MBit/s' },
  { value: '0x011C', label: '500 kBit/s' },
  { value: '0x031C', label: '250 kBit/s' },
  { value: '0x432F', label: '125 kBit/s' },
  { value: '0x472F', label: '100 kBit/s' },
  { value: '0x532F', label: '50 kBit/s' }
];

const PACKET_TYPE_LABELS = {
  normal_data_packet: 'Normal Data Packet',
  history_data_packet: 'History Data Packet',
  packet_not_found: 'Packet Not Found'
};

function App() {
  const [connected, setConnected] = useState(false);
  const [canInitialized, setCanInitialized] = useState(false);
  const [messages, setMessages] = useState([]);
  const [canId, setCanId] = useState('0x123');
  const [canData, setCanData] = useState(['00', '00', '00', '00', '00', '00', '00', '00']);
  const [pcanHandle, setPcanHandle] = useState('0x51'); // PCAN_USBBUS1
  const [baudRate, setBaudRate] = useState('0x011C'); // PCAN_BAUD_500K
  const [showTPMSDashboard, setShowTPMSDashboard] = useState(false);
  const [showTPMSConfig, setShowTPMSConfig] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [numTires, setNumTires] = useState('6');
  const [tireConfig, setTireConfig] = useState('2,4'); // Tires per axle
  const [activeView, setActiveView] = useState('data'); // 'data' or '2d'
  const [graphType, setGraphType] = useState('pressure'); // 'pressure', 'temperature', 'battery'
  const [tpmsConfigured, setTpmsConfigured] = useState(false);
  const [tpmsData, setTpmsData] = useState([]);
  const [testMode, setTestMode] = useState(false);
  const [selectedTire, setSelectedTire] = useState(null); // For 2D view modal
  const [showTireModal, setShowTireModal] = useState(false);
  const [tireHistory, setTireHistory] = useState({ pressure: {}, temperature: {}, battery: {} });
  const [modalGraphType, setModalGraphType] = useState('pressure');
  const maxHistoryPoints = 50;
  const ws = useRef(null);
  const testIntervalRef = useRef(null);

  const selectedHandleLabel = useMemo(() => {
    return PCAN_HANDLES.find(handle => handle.value === pcanHandle)?.label || 'Select a handle';
  }, [pcanHandle]);

  const selectedBaudLabel = useMemo(() => {
    return BAUD_RATES.find(rate => rate.value === baudRate)?.label || 'Select a baud rate';
  }, [baudRate]);

  const classifyPacketType = useCallback((message) => {
    if (!message || (!message.id && !Array.isArray(message.data))) {
      return 'packet_not_found';
    }

    if (message.packetType) {
      const normalized = message.packetType.toString().toLowerCase();
      if (normalized.includes('history')) return 'history_data_packet';
      if (normalized.includes('normal')) return 'normal_data_packet';
    }

    if (message.isHistory || (typeof message.type === 'string' && message.type.toLowerCase().includes('history'))) {
      return 'history_data_packet';
    }

    return 'normal_data_packet';
  }, []);

  const updateTPMSData = useCallback((message) => {
    // Parse TPMS data from CAN message
    // Example: Assume message format based on CAN ID
    // You can customize this based on your TPMS protocol
    const canId = parseInt(message.id, 16);
    
    // Example: IDs 0x100-0x10F are TPMS messages
    if (canId >= 0x100 && canId < 0x100 + tpmsData.length) {
      const tireIndex = canId - 0x100;
      const data = message.data;
      
      setTpmsData(prev => {
        const updated = [...prev];
        if (updated[tireIndex]) {
          // Example data parsing (customize based on your protocol)
          updated[tireIndex] = {
            ...updated[tireIndex],
            pressure: (data[0] + (data[1] << 8)) / 100, // PSI
            temperature: data[2] - 40, // Celsius
            status: data[3] === 0 ? 'OK' : data[3] === 1 ? 'Low' : data[3] === 2 ? 'High' : 'Warning',
            lastUpdate: new Date().toLocaleTimeString()
          };
        }
        return updated;
      });
    }
  }, [tpmsData.length]);

  useEffect(() => {
    console.log('App mounted - WebSocket connecting...');
    // Connect to WebSocket server
    const connectWebSocket = () => {
      try {
        ws.current = new WebSocket('ws://localhost:8765');
        console.log('WebSocket instance created');

        ws.current.onopen = () => {
          console.log('WebSocket connected');
          setConnected(true);
        };

        ws.current.onmessage = (event) => {
          try {
            const message = JSON.parse(event.data);
            
            if (message.type === 'status_response') {
              setCanInitialized(message.initialized);
              if (message.channel) setPcanHandle(message.channel);
              if (message.baudrate) setBaudRate(message.baudrate);
            } else if (message.type === 'initialize_response') {
              if (message.success) {
                setCanInitialized(true);
                alert('CAN interface initialized successfully!');
              } else {
                alert(`Initialization failed: ${message.message}`);
              }
            } else if (message.type === 'uninitialize_response') {
              if (message.success) {
                setCanInitialized(false);
                alert('CAN interface uninitialized successfully!');
              } else {
                alert(`Uninitialize failed: ${message.message}`);
              }
            } else if (message.type === 'send_response') {
              if (!message.success && message.message) {
                alert(message.message);
              }
            } else {
              // Regular CAN message
              const enrichedMessage = {
                ...message,
                packetCategory: classifyPacketType(message)
              };
              setMessages((prev) => [enrichedMessage, ...prev].slice(0, 100)); // Keep last 100 messages
              
              // Update TPMS data if dashboard is active
              if (tpmsConfigured && message.id) {
                updateTPMSData(enrichedMessage);
              }
            }
          } catch (error) {
            console.error('Error parsing message:', error);
          }
        };

        ws.current.onerror = (error) => {
          console.error('WebSocket error:', error);
        };

        ws.current.onclose = () => {
          console.log('WebSocket disconnected');
          setConnected(false);
          setCanInitialized(false);
          // Reconnect after 3 seconds
          setTimeout(connectWebSocket, 3000);
        };
      } catch (error) {
        console.error('Failed to create WebSocket:', error);
        setTimeout(connectWebSocket, 3000);
      }
    };

    connectWebSocket();

    return () => {
      if (ws.current) {
        ws.current.close();
      }
    };
  }, []);

  useEffect(() => {
    // Request status when connected
    if (connected && ws.current) {
      ws.current.send(JSON.stringify({ type: 'get_status' }));
    }
  }, [connected]);

  // Update TPMS data handler
  useEffect(() => {
    // This effect ensures updateTPMSData is available for message processing
  }, [tpmsConfigured, updateTPMSData]);

  const initializeCAN = () => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      alert('WebSocket is not connected');
      return;
    }

    const message = {
      type: 'initialize',
      channel: pcanHandle,
      baudrate: baudRate
    };

    ws.current.send(JSON.stringify(message));
  };

  const uninitializeCAN = () => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      alert('WebSocket is not connected');
      return;
    }

    const message = {
      type: 'uninitialize'
    };

    ws.current.send(JSON.stringify(message));
  };

  const toggleCANState = () => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      alert('WebSocket is not connected');
      return;
    }

    if (canInitialized) {
      uninitializeCAN();
    } else {
      initializeCAN();
    }
  };

  const handleCanDataChange = (index, value) => {
    // Allow only valid hex characters (0-9, A-F) and limit to 2 characters
    if (value === '' || /^[0-9A-Fa-f]{0,2}$/.test(value)) {
      const newData = [...canData];
      newData[index] = value.toUpperCase();
      setCanData(newData);
    }
  };

  const sendCanMessage = () => {
    if (!ws.current || ws.current.readyState !== WebSocket.OPEN) {
      alert('WebSocket is not connected');
      return;
    }

    try {
      // Convert data bytes, ensuring proper formatting
      const dataBytes = canData.map(byte => {
        // Handle empty values by treating them as '00'
        if (byte === '' || byte === null || byte === undefined) {
          return 0;
        }
        
        // Pad single character hex values with leading zero
        const formattedByte = byte.length === 1 ? '0' + byte : byte;
        return parseInt(formattedByte, 16);
      });
      
      // Validate that we have exactly 8 bytes
      if (dataBytes.length !== 8) {
        alert('Data must contain exactly 8 bytes');
        return;
      }
      
      const message = {
        type: 'send_can',
        id: canId,
        dlc: dataBytes.length,
        data: dataBytes,
        extended: false, // Default to standard frame (11-bit ID)
        rtr: false       // Default to data frame
      };

      ws.current.send(JSON.stringify(message));
    } catch (error) {
       console.error('Error sending CAN message:', error);
      alert('Invalid CAN data format. Please check your input.');
    }
  };

  const clearMessages = () => {
    setMessages([]);
  };

  const openTPMSConfig = () => {
    setShowTPMSConfig(true);
  };

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const getTirePosition = (tire) => {
    // Get tire configuration to calculate positions
    const configArr = tireConfig.split(',').map(n => parseInt(n.trim()));
    
    // Calculate which axle this tire belongs to and its position on that axle
    let tireIndex = tire.id - 1; // 0-based index
    let currentAxle = 0;
    let tiresBeforeThisAxle = 0;
    
    // Find which axle this tire is on
    for (let i = 0; i < configArr.length; i++) {
      if (tireIndex < tiresBeforeThisAxle + configArr[i]) {
        currentAxle = i;
        break;
      }
      tiresBeforeThisAxle += configArr[i];
    }
    
    // Position within the axle (0, 1, 2, 3...)
    const positionInAxle = tireIndex - tiresBeforeThisAxle;
    
    // Calculate horizontal position (X-axis) based on axle
    const truckLength = 46; // Length along the truck
    const truckFrontX = 27; // Starting X position
    const numAxles = configArr.length;
    const axleSpacing = numAxles > 1 ? truckLength / (numAxles - 1) : 0;
    const x = truckFrontX + (currentAxle * axleSpacing);
    
    // Calculate vertical position (Y-axis) based on side
    const tiresPerSide = configArr[currentAxle] / 2;
    const sidePosition = Math.floor(positionInAxle / 2); // Which position on this side (0, 1, 2...)
    const isTopSide = positionInAxle % 2 === 0; // Even indices go to top, odd to bottom
    
    const sideHeight = 16; // Vertical spacing for multiple tires on same side
    let y;
    
    if (isTopSide) {
      y = 26.5 - (sidePosition * sideHeight); // Top side
    } else {
      y = 73.5 + (sidePosition * sideHeight); // Bottom side
    }
    
    return { left: x, top: y };
  };

  const getGraphHeight = (tire, type) => {
    let value, max;
    
    if (type === 'pressure') {
      value = tire.pressure;
      max = 40; // Max PSI for scale
    } else if (type === 'temperature') {
      value = tire.temperature;
      max = 50; // Max temperature for scale
    } else if (type === 'battery') {
      value = tire.battery;
      max = 100; // Max battery %
    }
    
    return Math.min((value / max) * 100, 100);
  };

  const configureTPMS = () => {
    const tires = parseInt(numTires);
    const configArr = tireConfig.split(',').map(n => parseInt(n.trim()));
    
    if (tires < 1 || tires > 16) {
      alert('Please enter a valid number of tires (1-16)');
      return;
    }
    
    if (configArr.some(isNaN) || configArr.length === 0) {
      alert('Please enter valid tire configuration (e.g., 2,4)');
      return;
    }
    
    const totalFromConfig = configArr.reduce((a, b) => a + b, 0);
    if (totalFromConfig !== tires) {
      alert(`Tire configuration sum (${totalFromConfig}) must equal total tires (${tires})`);
      return;
    }
    
    // Initialize TPMS data structure
    const initialData = [];
    let tireIndex = 0;
    
    configArr.forEach((tiresPerAxle, axleIndex) => {
      for (let i = 0; i < tiresPerAxle; i++) {
        initialData.push({
          id: tireIndex + 1,
          axle: axleIndex + 1,
          position: i % 2 === 0 ? 'Left' : 'Right',
          pressure: 32.0 + Math.random() * 3, // Start with dummy values 32-35 PSI
          temperature: 25 + Math.random() * 10, // 25-35°C
          battery: 75 + Math.random() * 25, // 75-100%
          status: 'OK',
          lastUpdate: new Date().toLocaleTimeString()
        });
        tireIndex++;
      }
    });
    
    setTpmsData(initialData);
    setTpmsConfigured(true);
    setShowTPMSConfig(false);
    setShowTPMSDashboard(true);
    
    // Start test mode with dummy data updates
    startTestMode();
  };
  const startTestMode = () => {
    setTestMode(true);
    
    // Update dummy data every 2 seconds
    testIntervalRef.current = setInterval(() => {
      const now = new Date();
      const timeLabel = now.toLocaleTimeString();
      
      setTpmsData(prev => prev.map(tire => {
        const basePressure = 35 + (tire.id % 3) * 5;
        const baseTemp = 20 + (tire.id % 2) * 5;
        const baseBattery = 60 + (tire.id % 4) * 5;
        
        // Simulate variations
        const newPressure = basePressure + (Math.random() - 0.5) * 8;
        const newTemp = baseTemp + (Math.random() - 0.5) * 10;
        const newBattery = Math.max(0, Math.min(100, baseBattery + (Math.random() - 0.5) * 20));
        
        // Update history
        setTireHistory(prevHistory => {
          const newHistory = { ...prevHistory };
          
          ['pressure', 'temperature', 'battery'].forEach(type => {
            if (!newHistory[type][tire.id]) {
              newHistory[type][tire.id] = [];
            }
            
            const value = type === 'pressure' ? newPressure : 
                         type === 'temperature' ? newTemp : newBattery;
            
            newHistory[type][tire.id] = [
              ...newHistory[type][tire.id],
              { x: timeLabel, y: value }
            ].slice(-maxHistoryPoints);
          });
          
          return newHistory;
        });
        
        // Determine status based on pressure
        let status = 'OK';
        if (newPressure < 30) status = 'Low';
        else if (newPressure > 35) status = 'High';
        else if (newPressure < 31 || newPressure > 34) status = 'Warning';
        
        return {
          ...tire,
          pressure: newPressure,
          temperature: newTemp,
          battery: newBattery,
          status: status,
          lastUpdate: timeLabel
        };
      }));
    }, 2000);
  };

  const stopTestMode = () => {
    setTestMode(false);
    if (testIntervalRef.current) {
      clearInterval(testIntervalRef.current);
      testIntervalRef.current = null;
    }
  };

  const handleTireClick = (tire) => {
    setSelectedTire(tire);
    setShowTireModal(true);
    setModalGraphType('pressure');
  };

  // Cleanup test interval on unmount
  useEffect(() => {
    return () => {
      if (testIntervalRef.current) {
        clearInterval(testIntervalRef.current);
      }
    };
  }, []);

  return (
    <div className="App" style={{minHeight: '100vh'}}>
      <header className="App-header">
        <h1>🚗 CAN Bus Monitor</h1>
        <div className="header-controls">
          <button 
            onClick={openTPMSConfig} 
            className="tpms-btn"
          >
            🛞 TPMS Dashboard
          </button>
          {showTPMSDashboard && (
            <button 
              onClick={toggleSidebar} 
              className="sidebar-toggle-btn"
            >
              {sidebarOpen ? '✕ Close Sidebar' : '☰ CAN Controls'}
            </button>
          )}
          <div className="status-container">
            <div className={`connection-status ${connected ? 'connected' : 'disconnected'}`}>
              {connected ? '● WebSocket Connected' : '○ WebSocket Disconnected'}
            </div>
            <div className={`can-status ${canInitialized ? 'initialized' : 'not-initialized'}`}>
              {canInitialized ? '● CAN Initialized' : '○ CAN Not Initialized'}
            </div>
          </div>
        </div>
      </header>

      {/* TPMS Configuration Modal */}
      {showTPMSConfig && (
        <div className="modal-overlay" onClick={() => setShowTPMSConfig(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h2>Configure TPMS</h2>
            <p style={{color: '#ccc', fontSize: '14px', marginBottom: '15px'}}>Set up your tire pressure monitoring system</p>
            <div className="form-group">
              <label>Number of Tires:</label>
              <input
                type="number"
                min="1"
                max="16"
                value={numTires}
                onChange={(e) => setNumTires(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Tire Configuration per Axle:</label>
              <input
                type="text"
                value={tireConfig}
                onChange={(e) => setTireConfig(e.target.value)}
                placeholder="e.g., 2,4"
                style={{fontFamily: 'Courier New, monospace'}}
              />
              <small style={{color: '#999', fontSize: '12px', marginTop: '5px', display: 'block'}}>Enter tires per axle separated by commas (e.g., 2,4 for a 6-wheel truck)</small>
            </div>
            <div className="button-group">
              <button onClick={configureTPMS} className="init-btn">
                Configure
              </button>
              <button onClick={() => setShowTPMSConfig(false)} className="uninit-btn">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TPMS Dashboard with Sidebar Layout */}
      {showTPMSDashboard && (
        <div className="tpms-dashboard-layout">
          {/* Sidebar with CAN Controls */}
          <div className={`can-sidebar ${sidebarOpen ? 'open' : ''}`}>
            <div className="sidebar-header">
              <h3>CAN Controls</h3>
              <button className="close-sidebar-btn" onClick={toggleSidebar}>&times;</button>
            </div>
            
            <div className="sidebar-content">
              {/* PCAN Configuration */}
              <div className="sidebar-section">
                <h4>PCAN Configuration</h4>
                <div className="form-group">
                  <label>PCAN Handle (hex):</label>
                  <select 
                    value={pcanHandle} 
                    onChange={(e) => setPcanHandle(e.target.value)}
                    disabled={canInitialized}
                  >
                    {PCAN_HANDLES.map(handle => (
                      <option key={handle.value} value={handle.value}>{handle.label}</option>
                    ))}
                </select>
                </div>
                <div className="form-group">
                  <label>Baud Rate:</label>
                  <select 
                    value={baudRate} 
                    onChange={(e) => setBaudRate(e.target.value)}
                    disabled={canInitialized}
                  >
                    {BAUD_RATES.map(rate => (
                      <option key={rate.value} value={rate.value}>{rate.label}</option>
                    ))}
                </select>
                </div>
                <div className="button-group single">
                  <button
                    onClick={toggleCANState}
                    disabled={!connected}
                    className={`toggle-can-btn ${canInitialized ? 'uninit' : 'init'}`}
                  >
                    {canInitialized ? 'Uninitialize CAN' : 'Initialize CAN'}
                  </button>
                </div>
              </div>

              {/* Send CAN Message */}
              <div className="sidebar-section">
                <h4>Send CAN Message</h4>
                <div className="form-group">
                  <label>CAN ID (hex):</label>
                  <input
                    type="text"
                    value={canId}
                    onChange={(e) => setCanId(e.target.value)}
                    placeholder="0x123"
                    disabled={!canInitialized}
                  />
                </div>
                <div className="form-group">
                  <label>Data (8 bytes):</label>
                  <div className="byte-input-container">
                    {canData.map((byte, index) => (
                      <div key={index}>
                        <span className="byte-input-label">{index}</span>
                        <input
                          key={index}
                          type="text"
                          value={byte}
                          onChange={(e) => handleCanDataChange(index, e.target.value)}
                          placeholder="00"
                          className="byte-input"
                          disabled={!canInitialized}
                          maxLength={2}
                        />
                      </div>
                    ))}
                  </div>
                </div>
                <button className="primary-action-btn" onClick={sendCanMessage} disabled={!canInitialized}>
                  Send Message
                </button>
              </div>

              {/* Received Messages */}
              <div className="sidebar-section">
                <div className="section-header">
                  <h4>Received Messages ({messages.length})</h4>
                  <button onClick={clearMessages} className="clear-btn-small">Clear</button>
                </div>
                <div className="messages-list-small">
                  {messages.length === 0 ? (
                    <div className="no-messages">No messages...</div>
                  ) : (
                    messages.slice(0, 10).map((msg, index) => (
                      <div key={index} className="message-card-small">
                        <div className="message-id-small">ID: {msg.id}</div>
                        <div className="message-data-small">
                          {msg.dlc > 0 ? msg.data.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ') : 'No data'}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Main TPMS Dashboard Content */}
          <div className="tpms-main-content">
          <div className="tpms-header">
            <h1>TPMS Dashboard</h1>
            <p>Tire Pressure Monitoring System</p>
              <div className="tpms-controls">
                {testMode && <span className="test-mode-badge">TEST MODE</span>}
                <button onClick={() => {
                  setShowTPMSDashboard(false);
                  stopTestMode();
                }} className="close-btn">
                  ✕ Close
                </button>
              </div>
            </div>
            
            {/* View Switcher */}
            <div className="view-switcher">
              <button 
                className={`view-btn ${activeView === 'data' ? 'active' : ''}`}
                onClick={() => setActiveView('data')}
              >
                Data View
              </button>
              <button 
                className={`view-btn ${activeView === '2d' ? 'active' : ''}`}
                onClick={() => setActiveView('2d')}
              >
                2D View
              </button>
            </div>

            {/* Data View */}
            {activeView === 'data' && (
              <div className="tpms-grid">
                {tpmsData.map((tire) => (
                  <div key={tire.id} className={`tire-card status-${tire.status.toLowerCase()}`}>
                    <div className="tire-header">
                      <span className="tire-id">Tire {tire.id}</span>
                      <span className="tire-position">Axle {tire.axle} - {tire.position}</span>
                    </div>
                    <div className="tire-data">
                      <div className="data-item">
                        <span className="data-label">Pressure:</span>
                        <span className="data-value">{tire.pressure.toFixed(1)} PSI</span>
                      </div>
                      <div className="data-item">
                        <span className="data-label">Temp:</span>
                        <span className="data-value">{tire.temperature.toFixed(1)}°C</span>
                      </div>
                      <div className="data-item">
                        <span className="data-label">Battery:</span>
                        <span className="data-value">{tire.battery.toFixed(0)}%</span>
                      </div>
                    </div>
                    <div className="tire-status">
                      <span className={`status-badge status-${tire.status.toLowerCase()}`}>
                        {tire.status}
                      </span>
                      {tire.lastUpdate && (
                        <span className="last-update">{tire.lastUpdate}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* 2D Truck View */}
            {activeView === '2d' && (
              <div className="truck-2d-container">
                <div className="truck-2d-view">
                  <div className="truck-body">
                    <div className="truck-cab"></div>
                    <div className="truck-trailer"></div>
                  </div>
                  {tpmsData.map((tire) => (
                    <div
                      key={tire.id}
                      className={`tire-2d status-${tire.status.toLowerCase()}`}
                      style={{
                        position: 'absolute',
                        left: `${getTirePosition(tire).left}%`,
                        top: `${getTirePosition(tire).top}%`
                      }}
                      onClick={() => handleTireClick(tire)}
                      title={`Tire ${tire.id}: ${tire.pressure.toFixed(1)} PSI, ${tire.temperature.toFixed(1)}°C`}
                    >
                      <span className="tire-2d-label">{tire.id}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Graph Section - Multi-Tire Line Chart */}
            <div className="graph-section">
              <div className="graph-header">
                <div>
                  <h3>📈 Live Trends Explorer</h3>
                  <p className="graph-subtitle">
                    Compare tire performance in real time. Zoom to focus on recent fluctuations or reset to see the full history.
                  </p>
                </div>
                <div className="graph-toolbar">
                  <select 
                    value={graphType} 
                    onChange={(e) => setGraphType(e.target.value)}
                    className="graph-selector"
                  >
                    <option value="pressure">Pressure</option>
                    <option value="temperature">Temperature</option>
                    <option value="battery">Battery</option>
                  </select>
                  <div className="graph-zoom-controls">
                    <p style={{fontSize: '0.8rem', color: '#aaa', margin: 0}}>
                      Scroll to zoom, Drag to pan
                    </p>
                  </div>
                </div>
              </div>
              <div className="graph-container-large">
                <MultiTireChart 
                  tpmsData={tpmsData}
                  tireHistory={tireHistory}
                  graphType={graphType}
                />
              </div>
            </div>

            {/* Live Data Table */}
            <div className="live-data-section">
              <div className="live-data-header">
                <div>
                  <h3>📋 Live Data Table</h3>
                  <p className="live-data-subtitle">
                    Snapshot of every tire with the most recent pressure, temperature, battery and status readings.
                  </p>
                </div>
                <span className="live-data-subtitle">
                  {tpmsData.length ? `${tpmsData.length} tires reporting` : 'No tires configured yet'}
                </span>
              </div>
              
              <div className="live-data-table-container">
                <table className="live-data-table tpms-table">
                  <thead>
                    <tr>
                      <th>Tire</th>
                      <th>Axle</th>
                      <th>Side</th>
                      <th>Pressure (PSI)</th>
                      <th>Temp (°C)</th>
                      <th>Battery (%)</th>
                      <th>Status</th>
                      <th>Last Update</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tpmsData.length === 0 ? (
                      <tr>
                        <td colSpan="8" style={{ textAlign: 'center', color: '#999' }}>
                          Configure TPMS to start receiving live tire data.
                        </td>
                      </tr>
                    ) : (
                      tpmsData.map((tire) => (
                        <tr key={`table-row-${tire.id}`}>
                          <td className="data-value">Tire {tire.id}</td>
                          <td>{tire.axle}</td>
                          <td>{tire.position}</td>
                          <td className="data-value">{tire.pressure.toFixed(1)}</td>
                          <td className="data-value">{tire.temperature.toFixed(1)}</td>
                          <td className="data-value">{tire.battery.toFixed(0)}</td>
                          <td>
                            <span className={`status-badge status-${tire.status.toLowerCase()}`}>
                              {tire.status}
                            </span>
                          </td>
                          <td>{tire.lastUpdate || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Tire Detail Modal for 2D View */}
      {showTireModal && selectedTire && (
        <div className="modal-overlay" onClick={() => setShowTireModal(false)}>
          <div className="tire-detail-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tire-detail-header">
              <h2>🚛 Tire {selectedTire.id} Details</h2>
              <button className="close-btn" onClick={() => setShowTireModal(false)}>&times;</button>
            </div>
            
            {/* Live Data Cards */}
            <div className="tire-detail-cards">
              <div className="data-card pressure-card">
                <div className="card-icon">📊</div>
                <div className="card-label">Pressure</div>
                <div className="card-value">{selectedTire.pressure.toFixed(1)}</div>
                <div className="card-unit">PSI</div>
              </div>
              <div className="data-card temperature-card">
                <div className="card-icon">🌡️</div>
                <div className="card-label">Temperature</div>
                <div className="card-value">{selectedTire.temperature.toFixed(1)}</div>
                <div className="card-unit">°C</div>
              </div>
              <div className="data-card battery-card">
                <div className="card-icon">🔋</div>
                <div className="card-label">Battery</div>
                <div className="card-value">{selectedTire.battery.toFixed(0)}</div>
                <div className="card-unit">%</div>
              </div>
            </div>

            {/* Live Data Graph for Selected Tire */}
            <div className="tire-detail-graph-section">
              <div className="graph-controls-header">
                <h3>📈 Live Data Graph</h3>
                <div className="view-selector">
                  <select 
                    value={modalGraphType} 
                    onChange={(e) => setModalGraphType(e.target.value)}
                    className="view-selector-dropdown"
                  >
                    <option value="pressure">Pressure</option>
                    <option value="temperature">Temperature</option>
                    <option value="battery">Battery</option>
                  </select>
                </div>
              </div>
              <div className="tire-detail-graph-container">
                <SingleTireChart
                  tireHistory={tireHistory}
                  selectedTire={selectedTire}
                  modalGraphType={modalGraphType}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Original Container (Hidden when TPMS Dashboard is shown) */}
      {!showTPMSDashboard && (
        <div className="container">
          <div className="left-panel">
            <div className="init-section">
              <h2>PCAN Configuration</h2>
              <div className="form-group">
                <label>PCAN Handle (hex):</label>
                <select 
                  value={pcanHandle} 
                  onChange={(e) => setPcanHandle(e.target.value)}
                  disabled={canInitialized}
                >
                  {PCAN_HANDLES.map(handle => (
                    <option key={handle.value} value={handle.value}>{handle.label}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label>Baud Rate:</label>
                <select 
                  value={baudRate} 
                  onChange={(e) => setBaudRate(e.target.value)}
                  disabled={canInitialized}
                >
                  {BAUD_RATES.map(rate => (
                    <option key={rate.value} value={rate.value}>{rate.label}</option>
                  ))}
                </select>
              </div>
              <div className="button-group single">
                <button 
                  onClick={toggleCANState} 
                  disabled={!connected}
                  className={`toggle-can-btn ${canInitialized ? 'uninit' : 'init'}`}
                >
                  {canInitialized ? 'Uninitialize CAN' : 'Initialize CAN'}
                </button>
              </div>
            </div>

            <div className="send-section">
              <h2>Send CAN Message</h2>
              <div className="form-group">
                <label>CAN ID (hex):</label>
                <input
                  type="text"
                  value={canId}
                  onChange={(e) => setCanId(e.target.value)}
                  placeholder="0x123"
                  disabled={!canInitialized}
                />
              </div>
              <div className="form-group">
                <label>Data (8 bytes):</label>
                <div className="byte-input-container">
                    {canData.map((byte, index) => (
                      <input
                        key={index}
                        type="text"
                        value={byte}
                        onChange={(e) => handleCanDataChange(index, e.target.value)}
                        placeholder="00"
                        className="byte-input"
                        disabled={!canInitialized}
                        maxLength={2}
                      />
                    ))}
                  </div>
              </div>
              <button className="primary-action-btn" onClick={sendCanMessage} disabled={!canInitialized}>
                Send Message
              </button>
            </div>
          </div>

          <div className="messages-section">
            <div className="messages-header">
              <h2>Received Messages ({messages.length})</h2>
              <button onClick={clearMessages} className="clear-btn">Clear</button>
            </div>
            <div className="messages-list">
              {messages.length === 0 ? (
                <div className="no-messages">No messages received yet...</div>
              ) : (
                messages.map((msg, index) => (
                  <div key={index} className="message-card">
                    <div className="message-header">
                      <span className="message-id">ID: {msg.id}</span>
                      <span className="message-type">{msg.type}</span>
                      <span className="message-time">{new Date(msg.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <div className="message-stats">
                      <span className="message-cycle-time">Cycle Time: {msg.cycle_time.toFixed(2)} ms</span>
                      <span className="message-count">Count: {msg.count}</span>
                    </div>
                    <div className="message-data">
                      <strong>Data:</strong> {msg.dlc > 0 ? msg.data.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ') : 'No data'}
                    </div>
                    <div className="message-dlc">
                      <strong>Length:</strong> {msg.dlc}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
