import React, { useRef, useEffect, useState } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  TimeScale,
  Filler,
} from 'chart.js';
import zoomPlugin from 'chartjs-plugin-zoom';
import 'chartjs-adapter-date-fns';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  TimeScale,
  Filler,
  zoomPlugin
);

const MultiTireChart = ({ tpmsData, tireHistory, graphType }) => {
  const chartRef = useRef(null);
  const [chartDimensions, setChartDimensions] = useState({ width: 0, height: 0 });
  
  const colors = [
    '#00aaff', '#ff6384', '#4bc0c0', '#ff9f40', '#9966ff', '#ffcd56',
    '#c9cbcf', '#fe9c9c', '#a1de93', '#f6d0a3', '#a9a9f9', '#fbe29f'
  ];

  const createGradient = (ctx, area, color) => {
    const gradient = ctx.createLinearGradient(0, area.bottom, 0, area.top);
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.3, color + '33');
    gradient.addColorStop(1, color + '99');
    return gradient;
  };

  const datasets = tpmsData.map((tire, tireIdx) => {
    const color = colors[tireIdx % colors.length];
    const history = tireHistory[graphType]?.[tire.id] || [];
    
    return {
      label: `Tire ${tire.id}`,
      data: history.map(point => {
        const date = new Date(point.x);
        return isNaN(date) ? { x: point.x, y: point.y } : { x: date, y: point.y };
      }),
      borderColor: color,
      backgroundColor: (context) => {
        const chart = context.chart;
        const { ctx, chartArea } = chart;
        if (!chartArea) return null;
        return createGradient(ctx, chartArea, color);
      },
      tension: 0.4,
      fill: 'start',
      pointRadius: 1,
      pointHoverRadius: 8,
      pointBackgroundColor: color,
      borderWidth: 2,
    };
  });

  const data = {
    datasets: datasets,
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index',
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top',
        labels: {
            color: '#e0e0e0',
            usePointStyle: true,
            padding: 20,
            font: {
              size: 14,
              family: "'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', sans-serif"
            }
        }
      },
      title: {
        display: false,
      },
      tooltip: {
        backgroundColor: 'rgba(30, 30, 30, 0.95)',
        titleColor: '#fff',
        bodyColor: '#ddd',
        borderColor: 'rgba(255, 255, 255, 0.2)',
        borderWidth: 1,
        padding: 12,
        cornerRadius: 8,
        displayColors: true,
        boxPadding: 4,
        titleFont: {
          size: 14,
          weight: 'bold',
        },
        bodyFont: {
          size: 12
        }
      },
      zoom: {
        pan: {
          enabled: true,
          mode: 'x',
          threshold: 5,
        },
        zoom: {
          wheel: {
            enabled: true,
          },
          pinch: {
            enabled: true
          },
          mode: 'x',
        }
      }
    },
    scales: {
      x: {
        type: 'time',
        time: {
          unit: 'second',
          displayFormats: {
            second: 'HH:mm:ss'
          },
          tooltipFormat: 'PP HH:mm:ss',
        },
        ticks: {
          color: '#bbb',
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 10,
          font: {
            size: 12
          }
        },
        grid: {
            color: 'rgba(255, 255, 255, 0.08)',
            drawBorder: false,
        },
        border: {
            display: false
        }
      },
      y: {
        ticks: {
          color: '#bbb',
          font: {
            size: 12
          },
          padding: 10,
        },
        grid: {
            color: 'rgba(255, 255, 255, 0.08)',
            drawBorder: false,
        },
        border: {
            display: false
        },
        title: {
            display: true,
            text: graphType === 'pressure' ? 'Pressure (PSI)' : 
                  graphType === 'temperature' ? 'Temperature (°C)' : 'Battery (%)',
            color: '#ddd',
            font: {
                size: 14,
                weight: 'bold',
                family: "'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', sans-serif"
            },
            padding: {top: 0, bottom: 10}
        }
      },
    },
    animation: {
        duration: 200 
    }
  };

  const resetZoom = () => {
    if (chartRef.current) {
      chartRef.current.resetZoom();
    }
  };

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      setChartDimensions({
        width: window.innerWidth,
        height: window.innerHeight
      });
    };

    handleResize(); // Set initial dimensions
    window.addEventListener('resize', handleResize);
    
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <div style={{ 
      position: 'relative', 
      height: '100%', 
      width: '100%',
      minHeight: '300px'
    }}>
      <button 
        onClick={resetZoom} 
        className="graph-control-btn reset"
        style={{
          position: 'absolute',
          top: '-5px',
          right: '0px',
          zIndex: 10,
        }}
      >
        Reset Zoom
      </button>
      <Line 
        ref={chartRef} 
        options={options} 
        data={data} 
        style={{ 
          height: '100%', 
          width: '100%',
          maxHeight: 'calc(100vh - 200px)',
          minHeight: '300px'
        }} 
      />
    </div>
  );
};

export default MultiTireChart;