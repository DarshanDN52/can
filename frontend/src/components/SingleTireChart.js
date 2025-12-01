import React, { useState, useEffect } from 'react';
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
  Filler
);

const SingleTireChart = ({ tireHistory, selectedTire, modalGraphType }) => {
    const history = tireHistory[modalGraphType]?.[selectedTire.id] || [];
    const [chartDimensions, setChartDimensions] = useState({ width: 0, height: 0 });

    const color = modalGraphType === 'pressure' ? '#4CAF50' : 
                  modalGraphType === 'temperature' ? '#ff9800' : '#2196f3';
    
    const createGradient = (ctx, area) => {
      const gradient = ctx.createLinearGradient(0, area.bottom, 0, area.top);
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(0.3, color + '33');
      gradient.addColorStop(1, color + '99');
      return gradient;
    };

    const data = {
        datasets: [
            {
                label: `Tire ${selectedTire.id} ${modalGraphType}`,
                data: history.map(point => {
                  const date = new Date(point.x);
                  return isNaN(date) ? { x: point.x, y: point.y } : { x: date, y: point.y };
                }),
                borderColor: color,
                backgroundColor: (context) => {
                  const chart = context.chart;
                  const {ctx, chartArea} = chart;
                  if (!chartArea) return null;
                  return createGradient(ctx, chartArea);
                },
                tension: 0.4,
                fill: 'start',
                pointRadius: 2,
                pointHoverRadius: 8,
                pointBackgroundColor: color,
                borderWidth: 2,
            },
        ],
    };

    const options = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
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
            },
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
                    color: '#f0f0f0',
                    maxRotation: 0,
                    autoSkip: true,
                    maxTicksLimit: 7,
                    font: {
                      size: 11
                    }
                },
                grid: {
                    color: 'rgba(255, 255, 255, 0.08)',
                }
            },
            y: {
                ticks: {
                    color: '#f0f0f0',
                    font: {
                      size: 11
                    },
                    padding: 10,
                },
                grid: {
                    color: 'rgba(255, 255, 255, 0.08)',
                },
                title: {
                    display: true,
                    text: modalGraphType === 'pressure' ? 'Pressure (PSI)' :
                          modalGraphType === 'temperature' ? 'Temperature (°C)' : 'Battery (%)',
                    color: '#f0f0f0',
                    font: {
                      size: 12,
                      weight: 'bold'
                    }
                }
            },
        },
        animation: {
          duration: 200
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
        minHeight: '250px'
      }}>
        <Line 
          options={options} 
          data={data} 
          style={{ 
            height: '100%', 
            width: '100%',
            maxHeight: 'calc(100vh - 300px)',
            minHeight: '250px'
          }} 
        />
      </div>
    );
};

export default SingleTireChart;