import React, { useState, useRef, useEffect } from 'react';
import { Stage, Layer, Line, Rect, Circle, Text, Group, Arrow } from 'react-konva';
import { 
  MousePointer2, 
  Pencil, 
  Square, 
  Circle as CircleIcon, 
  Type, 
  Trash2, 
  Download, 
  Eye, 
  EyeOff,
  Plus,
  Minus,
  RotateCcw,
  Link2,
  Eraser,
  Maximize,
  Zap,
  Grid,
  Moon,
  Sun
} from 'lucide-react';
import { cn } from './lib/utils';
import { Tool, Element, NodeData, ConnectionData, DrawingLine, ShapeData, TextData } from './types';
import { motion, AnimatePresence } from 'motion/react';

const COLORS = [
  '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#4b5563', '#000000'
];

export default function App() {
  const [tool, setTool] = useState<Tool>('select');
  const [elements, setElements] = useState<Element[]>([]);
  const [history, setHistory] = useState<Element[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [color, setColor] = useState(COLORS[0]);
  const [isUiVisible, setIsUiVisible] = useState(true);
  const [scale, setScale] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [connectionStart, setConnectionStart] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isSnapToGrid, setIsSnapToGrid] = useState(false);
  const [laserLines, setLaserLines] = useState<DrawingLine[]>([]);
  const [ripples, setRipples] = useState<{ id: string; x: number; y: number }[]>([]);
  
  const stageRef = useRef<any>(null);
  const isDrawing = useRef(false);

  const [dimensions, setDimensions] = useState({
    width: window.innerWidth,
    height: window.innerHeight
  });

  const previousTool = useRef<Tool>('select');

  const GRID_SIZE = 20;

  const snapToGrid = (val: number) => {
    return isSnapToGrid ? Math.round(val / GRID_SIZE) * GRID_SIZE : val;
  };

  useEffect(() => {
    const interval = setInterval(() => {
      setLaserLines(prev => prev.filter(line => {
        const age = Date.now() - parseInt(line.id.split('-')[1]);
        return age < 1000; // Laser lines last 1 second
      }));
    }, 100);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (editingId) return;

      // Hold Space to pan
      if (e.code === 'Space' && tool !== 'select') {
        e.preventDefault();
        previousTool.current = tool;
        setTool('select');
        return;
      }

      // Tool shortcuts
      if (!e.ctrlKey && !e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 'v': setTool('select'); setConnectionStart(null); break;
          case 'escape': setTool('select'); setConnectionStart(null); setSelectedId(null); break;
          case 'p': setTool('pen'); setConnectionStart(null); break;
          case 'z': setTool('laser'); setConnectionStart(null); break;
          case 'n': setTool('node'); setConnectionStart(null); break;
          case 'l': setTool('connection'); break;
          case 't': setTool('text'); setConnectionStart(null); break;
          case 'r': setTool('rect'); setConnectionStart(null); break;
          case 'c': setTool('circle'); setConnectionStart(null); break;
          case 'h': setIsUiVisible(prev => !prev); break;
          case 'f': handleFitView(); break;
          case 'delete':
          case 'backspace': handleDelete(); break;
        }
      }

      // Undo shortcut
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      }

      // Export shortcut
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleExport();
      }

      // Direct typing to create or edit text
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const shortcutKeys = ['v', 'p', 'n', 'l', 't', 'r', 'c', 'h'];
        if (!shortcutKeys.includes(e.key.toLowerCase())) {
          // If something is already selected and it's editable, start editing it
          if (selectedId) {
            const el = elements.find(item => item.id === selectedId);
            if (el && (el.type === 'node' || el.type === 'text')) {
              // Update text with the first character typed
              setElements(elements.map(item => 
                item.id === selectedId ? { ...item, text: e.key } : item
              ));
              setEditingId(selectedId);
              return;
            }
          }

          // Otherwise create new text at mouse position
          const id = Math.random().toString(36).substring(7);
          const newText: TextData = {
            id,
            x: mousePos.x,
            y: mousePos.y,
            text: e.key,
            color,
            fontSize: 24,
            type: 'text'
          };
          saveToHistory([...elements, newText]);
          setSelectedId(id);
          setEditingId(id);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && previousTool.current !== 'select') {
        setTool(previousTool.current);
        previousTool.current = 'select';
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [tool, elements, history, selectedId, editingId, mousePos, color]);

  useEffect(() => {
    const handleResize = () => {
      setDimensions({
        width: window.innerWidth,
        height: window.innerHeight
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const saveToHistory = (newElements: Element[]) => {
    setHistory(prev => [...prev.slice(-19), elements]);
    setElements(newElements);
  };

  const handleFitView = () => {
    if (elements.length === 0) {
      setScale(1);
      setPosition({ x: 0, y: 0 });
      return;
    }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    elements.forEach((el: any) => {
      if (el.type === 'node' || el.type === 'text' || el.type === 'rect' || el.type === 'circle') {
        const x = el.x;
        const y = el.y;
        const w = el.width || el.radius * 2 || 100;
        const h = el.height || el.radius * 2 || 50;
        
        const left = el.type === 'node' ? x - 70 : (el.type === 'circle' ? x - el.radius : x);
        const top = el.type === 'node' ? y - 25 : (el.type === 'circle' ? y - el.radius : y);
        const right = left + w;
        const bottom = top + h;

        minX = Math.min(minX, left);
        minY = Math.min(minY, top);
        maxX = Math.max(maxX, right);
        maxY = Math.max(maxY, bottom);
      } else if (el.type === 'line') {
        for (let i = 0; i < el.points.length; i += 2) {
          minX = Math.min(minX, el.points[i]);
          minY = Math.min(minY, el.points[i+1]);
          maxX = Math.max(maxX, el.points[i]);
          maxY = Math.max(maxY, el.points[i+1]);
        }
      }
    });

    const padding = 50;
    const contentWidth = maxX - minX + padding * 2;
    const contentHeight = maxY - minY + padding * 2;

    const scaleX = dimensions.width / contentWidth;
    const scaleY = dimensions.height / contentHeight;
    const newScale = Math.min(scaleX, scaleY, 1.5); // Max scale 1.5

    setScale(newScale);
    setPosition({
      x: (dimensions.width - (maxX + minX) * newScale) / 2,
      y: (dimensions.height - (maxY + minY) * newScale) / 2
    });
  };

  const handleUndo = () => {
    if (history.length > 0) {
      const prev = history[history.length - 1];
      setHistory(history.slice(0, -1));
      setElements(prev);
      setSelectedId(null);
    }
  };

  const handleWheel = (e: any) => {
    e.evt.preventDefault();
    const scaleBy = 1.1;
    const stage = e.target.getStage();
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();

    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };

    const newScale = e.evt.deltaY > 0 ? oldScale / scaleBy : oldScale * scaleBy;
    
    // Limit scale between 0.1 and 5
    const limitedScale = Math.max(0.1, Math.min(5, newScale));

    setScale(limitedScale);
    setPosition({
      x: pointer.x - mousePointTo.x * limitedScale,
      y: pointer.y - mousePointTo.y * limitedScale,
    });
  };

  const handleMouseDown = (e: any) => {
    if (editingId) return;

    const stage = e.target.getStage();
    const pos = stage.getRelativePointerPosition();
    const id = Math.random().toString(36).substring(7);

    // Click ripple effect for video
    const rippleId = `ripple-${Date.now()}`;
    setRipples(prev => [...prev, { id: rippleId, x: pos.x, y: pos.y }]);
    setTimeout(() => setRipples(prev => prev.filter(r => r.id !== rippleId)), 600);

    if (tool === 'select') {
      const clickedOnEmpty = e.target === stage;
      if (clickedOnEmpty) {
        setSelectedId(null);
      }
      return;
    }

    if (tool === 'pen') {
      isDrawing.current = true;
      const newLine: DrawingLine = {
        id,
        points: [pos.x, pos.y],
        color,
        strokeWidth: 3,
        type: 'line'
      };
      setElements([...elements, newLine]);
    } else if (tool === 'laser') {
      isDrawing.current = true;
      const laserId = `laser-${Date.now()}`;
      const newLaser: DrawingLine = {
        id: laserId,
        points: [pos.x, pos.y],
        color: '#ff0000',
        strokeWidth: 4,
        type: 'line'
      };
      setLaserLines([...laserLines, newLaser]);
    } else if (tool === 'rect') {
      const newRect: ShapeData = {
        id,
        x: snapToGrid(pos.x),
        y: snapToGrid(pos.y),
        width: 0,
        height: 0,
        color,
        type: 'rect'
      };
      setElements([...elements, newRect]);
      setSelectedId(id);
      isDrawing.current = true;
    } else if (tool === 'circle') {
      const newCircle: ShapeData = {
        id,
        x: snapToGrid(pos.x),
        y: snapToGrid(pos.y),
        radius: 0,
        color,
        type: 'circle'
      };
      setElements([...elements, newCircle]);
      setSelectedId(id);
      isDrawing.current = true;
    } else if (tool === 'node') {
      const newNode: NodeData = {
        id,
        x: snapToGrid(pos.x),
        y: snapToGrid(pos.y),
        text: 'Nội dung...',
        color,
        type: 'node'
      };
      saveToHistory([...elements, newNode]);
      setSelectedId(id);
      setEditingId(id);
    } else if (tool === 'text') {
      const newText: TextData = {
        id,
        x: snapToGrid(pos.x),
        y: snapToGrid(pos.y),
        text: 'Nhập văn bản...',
        color,
        fontSize: 20,
        type: 'text'
      };
      saveToHistory([...elements, newText]);
      setSelectedId(id);
      setEditingId(id);
    }
  };

  const handleMouseMove = (e: any) => {
    const stage = e.target.getStage();
    const point = stage.getRelativePointerPosition();
    setMousePos(point);

    if (!isDrawing.current) return;
    const lastElement = elements[elements.length - 1];

    if (tool === 'pen' && lastElement?.type === 'line') {
      const newElements = elements.slice();
      const updatedLine = { ...lastElement } as DrawingLine;
      updatedLine.points = updatedLine.points.concat([point.x, point.y]);
      newElements[elements.length - 1] = updatedLine;
      setElements(newElements);
    } else if (tool === 'laser') {
      const lastLine = laserLines[laserLines.length - 1];
      const newPoints = [...lastLine.points, point.x, point.y];
      setLaserLines([...laserLines.slice(0, -1), { ...lastLine, points: newPoints }]);
    } else if (tool === 'rect' && lastElement?.type === 'rect') {
      const newElements = elements.slice();
      const updatedRect = { ...lastElement } as ShapeData;
      updatedRect.width = snapToGrid(point.x) - updatedRect.x;
      updatedRect.height = snapToGrid(point.y) - updatedRect.y;
      newElements[elements.length - 1] = updatedRect;
      setElements(newElements);
    } else if (tool === 'circle' && lastElement?.type === 'circle') {
      const newElements = elements.slice();
      const updatedCircle = { ...lastElement } as ShapeData;
      const dx = snapToGrid(point.x) - updatedCircle.x;
      const dy = snapToGrid(point.y) - updatedCircle.y;
      updatedCircle.radius = Math.sqrt(dx * dx + dy * dy);
      newElements[elements.length - 1] = updatedCircle;
      setElements(newElements);
    }
  };

  const handleMouseUp = () => {
    if (isDrawing.current) {
      saveToHistory(elements);
    }
    isDrawing.current = false;
  };

  const handleDelete = () => {
    if (selectedId) {
      saveToHistory(elements.filter(el => el.id !== selectedId));
      setSelectedId(null);
    }
  };

  const handleClear = () => {
    if (confirm('Bạn có chắc chắn muốn xóa toàn bộ bảng?')) {
      saveToHistory([]);
      setSelectedId(null);
    }
  };

  const handleExport = () => {
    const uri = stageRef.current.toDataURL();
    const link = document.createElement('a');
    link.download = 'mindmap-export.png';
    link.href = uri;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleNodeDrag = (id: string, e: any) => {
    const newElements = elements.map(el => {
      if (el.id === id) {
        return { 
          ...el, 
          x: snapToGrid(e.target.x()), 
          y: snapToGrid(e.target.y()) 
        };
      }
      return el;
    });
    setElements(newElements);
  };

  const autoCreateNode = (parentId: string, direction: 'up' | 'down' | 'left' | 'right') => {
    const parent = elements.find(el => el.id === parentId) as any;
    if (!parent) return;

    const id = Math.random().toString(36).substring(7);
    const offset = 200;
    let x = parent.x;
    let y = parent.y;

    if (direction === 'up') y -= offset;
    if (direction === 'down') y += offset;
    if (direction === 'left') x -= offset;
    if (direction === 'right') x += offset;

    const newNode: NodeData = {
      id,
      x,
      y,
      text: 'Nội dung...',
      color: parent.color,
      bgColor: parent.bgColor,
      type: 'node'
    };

    const newConnection: ConnectionData = {
      id: Math.random().toString(36).substring(7),
      fromId: parentId,
      toId: id,
      color: parent.color,
      type: 'connection'
    };

    saveToHistory([...elements, newNode, newConnection]);
    setSelectedId(id);
    setEditingId(id);
  };

  const changeBgColor = (id: string, bgColor: string) => {
    saveToHistory(elements.map(el => 
      el.id === id && el.type === 'node' ? { ...el, bgColor } : el
    ));
  };

  const handleTextChange = (id: string, newText: string) => {
    saveToHistory(elements.map(el => {
      if (el.id === id && (el.type === 'node' || el.type === 'text')) {
        return { ...el, text: newText };
      }
      return el;
    }));
    setEditingId(null);
  };

  const handleElementClick = (id: string) => {
    if (tool === 'connection') {
      if (!connectionStart) {
        setConnectionStart(id);
      } else if (connectionStart !== id) {
        const newConnection: ConnectionData = {
          id: Math.random().toString(36).substring(7),
          fromId: connectionStart,
          toId: id,
          color,
          type: 'connection'
        };
        saveToHistory([...elements, newConnection]);
        setConnectionStart(null);
      }
    } else if (tool === 'select') {
      setSelectedId(id);
    }
  };

  const getConnectionPoints = (conn: ConnectionData) => {
    const fromEl = elements.find(el => el.id === conn.fromId) as any;
    const toEl = elements.find(el => el.id === conn.toId) as any;
    if (!fromEl || !toEl) return [0, 0, 0, 0];
    
    const getCenter = (el: any) => {
      if (el.type === 'node' || el.type === 'circle') {
        return { x: el.x, y: el.y };
      }
      if (el.type === 'rect') {
        return { x: el.x + el.width / 2, y: el.y + el.height / 2 };
      }
      if (el.type === 'text') {
        // Approximate text center
        return { x: el.x + 50, y: el.y + 20 };
      }
      return { x: el.x, y: el.y };
    };

    const from = getCenter(fromEl);
    const to = getCenter(toEl);

    return [from.x, from.y, to.x, to.y];
  };

  const getEditingElement = () => {
    if (!editingId) return null;
    return elements.find(el => el.id === editingId);
  };

  const editingElement = getEditingElement();
  const isPositionable = editingElement && (editingElement.type === 'node' || editingElement.type === 'text');

  return (
    <div className="relative w-full h-screen bg-[#f8f9fa] overflow-hidden font-sans">
      {/* Background Grid */}
      <div 
        className={cn(
          "absolute inset-0 pointer-events-none opacity-[0.03] transition-opacity duration-500",
          isDarkMode ? "opacity-[0.05]" : "opacity-[0.03]"
        )}
        style={{ 
          backgroundImage: `radial-gradient(${isDarkMode ? '#fff' : '#000'} 1px, transparent 1px)`,
          backgroundSize: '20px 20px'
        }} 
      />

      {/* Mini Tool Indicator (Visible when UI is hidden) */}
      <AnimatePresence>
        {!isUiVisible && (
          <motion.div 
            key="mini-toolbar"
            initial={{ y: -50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -50, opacity: 0 }}
            className={cn(
              "absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-3 py-1.5 border rounded-full shadow-sm transition-colors duration-500",
              isDarkMode 
                ? "bg-slate-900/50 backdrop-blur-sm border-slate-800 text-slate-300" 
                : "bg-white/30 backdrop-blur-sm border-white/20 text-slate-600"
            )}
          >
            <div className={cn(
              "p-1.5 rounded-full",
              isDarkMode ? "bg-white text-slate-900" : "bg-slate-900 text-white"
            )}>
              {tool === 'select' && <MousePointer2 size={14} />}
              {tool === 'pen' && <Pencil size={14} />}
              {tool === 'node' && <Plus size={14} />}
              {tool === 'connection' && <Link2 size={14} />}
              {tool === 'text' && <Type size={14} />}
              {tool === 'rect' && <Square size={14} />}
              {tool === 'circle' && <CircleIcon size={14} />}
              {tool === 'laser' && <Zap size={14} />}
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-60">
              {connectionStart ? 'Đang kết nối...' : (tool === 'select' ? 'Chọn' : tool === 'pen' ? 'Vẽ' : tool === 'node' ? 'Khối' : tool === 'text' ? 'Chữ' : tool === 'connection' ? 'Mũi tên' : tool === 'laser' ? 'Laser' : 'Công cụ')}
            </span>
          </motion.div>
        )}
        {isUiVisible && (
          <motion.div 
            key="main-toolbar"
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className={cn(
              "absolute top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 p-2 border rounded-2xl shadow-xl transition-colors duration-500",
              isDarkMode 
                ? "bg-slate-900/80 backdrop-blur-md border-slate-800" 
                : "bg-white/80 backdrop-blur-md border-slate-200"
            )}
          >
            <ToolbarButton 
              active={tool === 'select'} 
              onClick={() => { setTool('select'); setConnectionStart(null); }} 
              icon={<MousePointer2 size={20} />} 
              label="Chọn (V)"
              isDarkMode={isDarkMode}
            />
            <ToolbarButton 
              active={tool === 'pen'} 
              onClick={() => { setTool('pen'); setConnectionStart(null); }} 
              icon={<Pencil size={20} />} 
              label="Vẽ tay (P)"
              isDarkMode={isDarkMode}
            />
            <ToolbarButton 
              active={tool === 'laser'} 
              onClick={() => { setTool('laser'); setConnectionStart(null); }} 
              icon={<Zap size={20} />} 
              label="Laser (Z)"
              isDarkMode={isDarkMode}
            />
            <ToolbarButton 
              active={tool === 'node'} 
              onClick={() => { setTool('node'); setConnectionStart(null); }} 
              icon={<Square size={20} />} 
              label="Khối (N)"
              isDarkMode={isDarkMode}
            />
            <ToolbarButton 
              active={tool === 'connection'} 
              onClick={() => setTool('connection')} 
              icon={<Link2 size={20} />} 
              label={tool === 'connection' ? "Chọn nút để nối" : "Mũi tên (L)"}
              showLabel={tool === 'connection'}
              isDarkMode={isDarkMode}
            />
            <div className={cn("w-px h-6 mx-1", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
            <ToolbarButton 
              active={tool === 'text'} 
              onClick={() => { setTool('text'); setConnectionStart(null); }} 
              icon={<Type size={20} />} 
              label="Văn bản (T)"
              isDarkMode={isDarkMode}
            />
            <div className={cn("w-px h-6 mx-1", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
            <div className="flex items-center gap-1 px-2">
              {COLORS.map(c => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={cn(
                    "w-6 h-6 rounded-full border-2 transition-all",
                    color === c ? (isDarkMode ? "border-white scale-110" : "border-slate-400 scale-110") : "border-transparent hover:scale-110"
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action Sidebar */}
      <AnimatePresence>
        {isUiVisible && (
          <motion.div 
            initial={{ x: 100, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 100, opacity: 0 }}
            className={cn(
              "absolute right-6 top-1/2 -translate-y-1/2 z-50 flex flex-col gap-3 p-2 border rounded-2xl shadow-xl transition-colors duration-500",
              isDarkMode 
                ? "bg-slate-900/80 backdrop-blur-md border-slate-800" 
                : "bg-white/80 backdrop-blur-md border-slate-200"
            )}
          >
            <ActionButton onClick={handleExport} icon={<Download size={20} />} label="Xuất ảnh" isDarkMode={isDarkMode} />
            <ActionButton onClick={handleUndo} icon={<RotateCcw size={20} />} label="Hoàn tác" disabled={history.length === 0} isDarkMode={isDarkMode} />
            <ActionButton onClick={handleDelete} icon={<Trash2 size={20} />} label="Xóa" disabled={!selectedId} isDarkMode={isDarkMode} />
            <ActionButton onClick={handleClear} icon={<Eraser size={20} />} label="Xóa tất cả" isDarkMode={isDarkMode} />
            <div className={cn("w-full h-px my-1", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
            <ActionButton 
              onClick={() => setIsSnapToGrid(!isSnapToGrid)} 
              icon={<Grid size={20} className={isSnapToGrid ? "text-blue-500" : ""} />} 
              label={isSnapToGrid ? "Tắt lưới" : "Bật lưới"} 
              isDarkMode={isDarkMode}
            />
            <ActionButton 
              onClick={() => setIsDarkMode(!isDarkMode)} 
              icon={isDarkMode ? <Sun size={20} /> : <Moon size={20} />} 
              label={isDarkMode ? "Chế độ sáng" : "Chế độ tối"} 
              isDarkMode={isDarkMode}
            />
            <div className={cn("w-full h-px my-1", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
            <ActionButton onClick={() => setScale(s => Math.min(s + 0.1, 3))} icon={<Plus size={20} />} label="Phóng to" isDarkMode={isDarkMode} />
            <div className={cn("text-[10px] font-bold text-center py-1", isDarkMode ? "text-slate-500" : "text-slate-400")}>
              {Math.round(scale * 100)}%
            </div>
            <ActionButton onClick={() => setScale(s => Math.max(s - 0.1, 0.5))} icon={<Minus size={20} />} label="Thu nhỏ" isDarkMode={isDarkMode} />
            <ActionButton onClick={() => { setScale(1); setPosition({ x: 0, y: 0 }); }} icon={<RotateCcw size={20} />} label="Đặt lại" isDarkMode={isDarkMode} />
            <ActionButton onClick={handleFitView} icon={<Maximize size={20} />} label="Vừa màn hình (F)" isDarkMode={isDarkMode} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toggle UI Button */}
      <div className="absolute bottom-6 right-6 z-50 flex flex-col items-end gap-2">
        <button
          onClick={() => setIsUiVisible(!isUiVisible)}
          className={cn(
            "p-4 rounded-full shadow-2xl hover:scale-105 transition-all active:scale-95",
            isDarkMode 
              ? "bg-white text-slate-900 shadow-white/10" 
              : "bg-slate-900 text-white shadow-slate-900/20"
          )}
        >
          {isUiVisible ? <EyeOff size={24} /> : <Eye size={24} />}
        </button>
      </div>

      {/* Canvas */}
      <div className={cn(
        "w-full h-full cursor-crosshair transition-colors duration-500",
        isDarkMode ? "bg-slate-950" : "bg-slate-50"
      )}>
        {isSnapToGrid && (
          <div 
            className="absolute inset-0 pointer-events-none opacity-10"
            style={{
              backgroundImage: `radial-gradient(${isDarkMode ? '#fff' : '#000'} 1px, transparent 1px)`,
              backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
              transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
              transformOrigin: '0 0'
            }}
          />
        )}
        <Stage
          width={dimensions.width}
          height={dimensions.height}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onWheel={handleWheel}
          onDblClick={(e) => {
            if (e.target === stageRef.current) {
              const pos = stageRef.current.getRelativePointerPosition();
              const id = Math.random().toString(36).substring(7);
              const newNode: NodeData = {
                id,
                x: pos.x,
                y: pos.y,
                text: 'Nội dung...',
                color,
                type: 'node'
              };
              saveToHistory([...elements, newNode]);
              setSelectedId(id);
              setEditingId(id);
            }
          }}
          ref={stageRef}
          scaleX={scale}
          scaleY={scale}
          x={position.x}
          y={position.y}
          draggable={tool === 'select' && !editingId}
          onDragEnd={(e) => {
            if (tool === 'select' && e.target === stageRef.current) {
              setPosition({ x: e.target.x(), y: e.target.y() });
            }
          }}
        >
          <Layer>
            {/* Click Ripples for Video Feedback */}
            {ripples.map(ripple => (
              <Circle
                key={ripple.id}
                x={ripple.x}
                y={ripple.y}
                radius={30}
                stroke="#3b82f6"
                strokeWidth={2}
                opacity={0.5}
                scaleX={1.5}
                scaleY={1.5}
                listening={false}
              />
            ))}

            {/* Laser Pointer Lines */}
            {laserLines.map((line) => (
              <Line
                key={line.id}
                points={line.points}
                stroke={line.color}
                strokeWidth={line.strokeWidth}
                tension={0.5}
                lineCap="round"
                lineJoin="round"
                opacity={Math.max(0, 1 - (Date.now() - parseInt(line.id.split('-')[1])) / 1000)}
                listening={false}
              />
            ))}

            {/* Preview Connection Line */}
            {connectionStart && (
              <Arrow
                points={[
                  (() => {
                    const el = elements.find(item => item.id === connectionStart) as any;
                    if (!el) return 0;
                    if (el.type === 'node' || el.type === 'circle') return el.x;
                    if (el.type === 'rect') return el.x + el.width / 2;
                    if (el.type === 'text') return el.x + 50;
                    return el.x;
                  })(),
                  (() => {
                    const el = elements.find(item => item.id === connectionStart) as any;
                    if (!el) return 0;
                    if (el.type === 'node' || el.type === 'circle') return el.y;
                    if (el.type === 'rect') return el.y + el.height / 2;
                    if (el.type === 'text') return el.y + 20;
                    return el.y;
                  })(),
                  mousePos.x,
                  mousePos.y
                ]}
                stroke={color}
                strokeWidth={2}
                dash={[5, 5]}
                opacity={0.5}
              />
            )}

            {elements.filter(el => el.type === 'connection').map((conn: any) => (
              <Arrow
                key={conn.id}
                points={getConnectionPoints(conn)}
                stroke={conn.color}
                strokeWidth={2}
                fill={conn.color}
                pointerLength={10}
                pointerWidth={10}
                opacity={selectedId === conn.id ? 0.5 : 0.8}
                onClick={() => tool === 'select' && setSelectedId(conn.id)}
              />
            ))}

            {elements.map((el) => {
              if (el.type === 'line') {
                return (
                  <Line
                    key={el.id}
                    points={el.points}
                    stroke={el.color}
                    strokeWidth={el.strokeWidth}
                    tension={0.5}
                    lineCap="round"
                    lineJoin="round"
                    onClick={() => tool === 'select' && setSelectedId(el.id)}
                    opacity={selectedId === el.id ? 0.5 : 1}
                  />
                );
              }
              if (el.type === 'rect') {
                return (
                  <Rect
                    key={el.id}
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    stroke={el.color}
                    strokeWidth={2}
                    onClick={() => handleElementClick(el.id)}
                    draggable={tool === 'select'}
                    onDragEnd={(e) => {
                      const newElements = elements.map(item => 
                        item.id === el.id ? { ...item, x: e.target.x(), y: e.target.y() } : item
                      );
                      setElements(newElements);
                    }}
                    strokeScaleEnabled={false}
                    dash={selectedId === el.id ? [5, 5] : undefined}
                  />
                );
              }
              if (el.type === 'circle') {
                return (
                  <Circle
                    key={el.id}
                    x={el.x}
                    y={el.y}
                    radius={el.radius}
                    stroke={el.color}
                    strokeWidth={2}
                    onClick={() => handleElementClick(el.id)}
                    draggable={tool === 'select'}
                    onDragEnd={(e) => {
                      const newElements = elements.map(item => 
                        item.id === el.id ? { ...item, x: e.target.x(), y: e.target.y() } : item
                      );
                      setElements(newElements);
                    }}
                    strokeScaleEnabled={false}
                    dash={selectedId === el.id ? [5, 5] : undefined}
                  />
                );
              }
              if (el.type === 'node') {
                return (
                  <MindMapNode
                    key={el.id}
                    node={el}
                    isSelected={selectedId === el.id || connectionStart === el.id}
                    onSelect={() => handleElementClick(el.id)}
                    onDrag={(e) => handleNodeDrag(el.id, e)}
                    onDoubleClick={() => setEditingId(el.id)}
                    isSelectTool={tool === 'select'}
                    isDarkMode={isDarkMode}
                  />
                );
              }
              if (el.type === 'text') {
                return (
                  <TextElement
                    key={el.id}
                    data={el}
                    isSelected={selectedId === el.id || connectionStart === el.id}
                    onSelect={() => handleElementClick(el.id)}
                    onDrag={(e) => handleNodeDrag(el.id, e)}
                    onDoubleClick={() => setEditingId(el.id)}
                    isSelectTool={tool === 'select'}
                    isDarkMode={isDarkMode}
                  />
                );
              }
              return null;
            })}
          </Layer>
        </Stage>
      </div>

      {/* Text Editor Overlay */}
      {editingElement && (editingElement.type === 'node' || editingElement.type === 'text') && (
        <div 
          className="absolute z-[100] flex items-center justify-center"
          style={{
            left: (editingElement.x * scale) + position.x,
            top: (editingElement.y * scale) + position.y,
            transform: 'translate(-50%, -50%)'
          }}
        >
          {editingElement.type === 'node' ? (
            <input
              autoFocus
              className={cn(
                "px-4 py-2 text-center text-sm font-medium border-2 border-blue-500 rounded-xl outline-none shadow-2xl",
                isDarkMode ? "bg-slate-800 text-white" : "bg-white text-slate-900"
              )}
              style={{ width: 140 * scale }}
              defaultValue={editingElement.text}
              onBlur={(e) => handleTextChange(editingElement.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleTextChange(editingElement.id, e.currentTarget.value);
                }
              }}
            />
          ) : editingElement.type === 'text' ? (
            <textarea
              autoFocus
              className={cn(
                "p-4 text-left text-lg font-medium border-2 border-blue-500 rounded-xl outline-none shadow-2xl resize-none",
                isDarkMode ? "bg-slate-800 text-white" : "bg-white text-slate-900"
              )}
              style={{ 
                width: 300 * scale, 
                height: 150 * scale,
                color: isDarkMode && editingElement.color === "#000000" ? "#f8fafc" : editingElement.color,
                fontSize: editingElement.fontSize * scale
              }}
              defaultValue={editingElement.text}
              onBlur={(e) => handleTextChange(editingElement.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  handleTextChange(editingElement.id, e.currentTarget.value);
                }
              }}
            />
          ) : null}
        </div>
      )}

      {/* Quick Actions Overlay */}
      {selectedId && !editingId && isUiVisible && (
        <>
          {/* Auto-create buttons */}
          {(() => {
            const el = elements.find(item => item.id === selectedId) as any;
            if (!el || el.type !== 'node') return null;
            
            const centerX = (el.x * scale) + position.x;
            const centerY = (el.y * scale) + position.y;
            const dist = 60 * scale;

            return (
              <div className="absolute inset-0 pointer-events-none z-[90]">
                <button 
                  onClick={() => autoCreateNode(selectedId, 'up')}
                  className={cn(
                    "absolute p-1 border rounded-full shadow-md pointer-events-auto transition-transform hover:scale-110",
                    isDarkMode ? "bg-slate-800 border-slate-700 hover:bg-slate-700" : "bg-white border-slate-200 hover:bg-slate-50"
                  )}
                  style={{ left: centerX, top: centerY - dist, transform: 'translate(-50%, -50%)' }}
                >
                  <Plus size={14} className="text-slate-400" />
                </button>
                <button 
                  onClick={() => autoCreateNode(selectedId, 'down')}
                  className={cn(
                    "absolute p-1 border rounded-full shadow-md pointer-events-auto transition-transform hover:scale-110",
                    isDarkMode ? "bg-slate-800 border-slate-700 hover:bg-slate-700" : "bg-white border-slate-200 hover:bg-slate-50"
                  )}
                  style={{ left: centerX, top: centerY + dist, transform: 'translate(-50%, -50%)' }}
                >
                  <Plus size={14} className="text-slate-400" />
                </button>
                <button 
                  onClick={() => autoCreateNode(selectedId, 'left')}
                  className={cn(
                    "absolute p-1 border rounded-full shadow-md pointer-events-auto transition-transform hover:scale-110",
                    isDarkMode ? "bg-slate-800 border-slate-700 hover:bg-slate-700" : "bg-white border-slate-200 hover:bg-slate-50"
                  )}
                  style={{ left: centerX - dist * 1.5, top: centerY, transform: 'translate(-50%, -50%)' }}
                >
                  <Plus size={14} className="text-slate-400" />
                </button>
                <button 
                  onClick={() => autoCreateNode(selectedId, 'right')}
                  className={cn(
                    "absolute p-1 border rounded-full shadow-md pointer-events-auto transition-transform hover:scale-110",
                    isDarkMode ? "bg-slate-800 border-slate-700 hover:bg-slate-700" : "bg-white border-slate-200 hover:bg-slate-50"
                  )}
                  style={{ left: centerX + dist * 1.5, top: centerY, transform: 'translate(-50%, -50%)' }}
                >
                  <Plus size={14} className="text-slate-400" />
                </button>
              </div>
            );
          })()}

          <div 
            className="absolute z-[100] flex flex-col items-center gap-2"
            style={(() => {
              const el = elements.find(item => item.id === selectedId) as any;
              if (!el) return {};
              
              let centerX = el.x;
              let centerY = el.y;
              
              if (el.type === 'rect') {
                centerX = el.x + el.width / 2;
                centerY = el.y;
              } else if (el.type === 'text') {
                centerX = el.x + 50;
                centerY = el.y;
              } else if (el.type === 'node') {
                centerY = el.y - 25; // Top of the node
              }
              
              return {
                left: (centerX * scale) + position.x,
                top: ((centerY - 40) * scale) + position.y,
                transform: 'translateX(-50%)'
              };
            })()}
          >
            <div className={cn(
              "flex items-center gap-2 p-1 border rounded-full shadow-xl transition-colors duration-500",
              isDarkMode ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200"
            )}>
              <button
                onClick={() => {
                  setTool('connection');
                  setConnectionStart(selectedId);
                }}
                className={cn(
                  "p-2 rounded-full transition-colors",
                  isDarkMode ? "text-slate-400 hover:bg-slate-800" : "text-slate-600 hover:bg-slate-100"
                )}
                title="Tạo mũi tên kết nối"
              >
                <Link2 size={16} />
              </button>
              
              {elements.find(el => el.id === selectedId)?.type === 'node' && (
                <>
                  <div className={cn("w-px h-4", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
                  <div className="flex items-center gap-1 px-1">
                    {['#ffffff', '#fef3c7', '#dcfce7', '#dbeafe', '#f3e8ff', '#fee2e2'].map(c => (
                      <button
                        key={c}
                        onClick={() => changeBgColor(selectedId, c)}
                        className={cn(
                          "w-4 h-4 rounded-full border transition-transform hover:scale-125",
                          isDarkMode ? "border-slate-700" : "border-slate-200",
                          (elements.find(el => el.id === selectedId) as any).bgColor === c && (isDarkMode ? "ring-2 ring-slate-500 ring-offset-1 ring-offset-slate-900" : "ring-2 ring-slate-400 ring-offset-1")
                        )}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </>
              )}

              <div className={cn("w-px h-4", isDarkMode ? "bg-slate-800" : "bg-slate-200")} />
              <button
                onClick={handleDelete}
                className={cn(
                  "p-2 rounded-full transition-colors",
                  isDarkMode ? "text-red-400 hover:bg-red-900/30" : "text-red-600 hover:bg-red-50"
                )}
                title="Xóa"
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        </>
      )}
      {/* Instructions Overlay */}
      {isUiVisible && elements.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className={cn(
              "text-center space-y-4 max-w-md p-8 rounded-3xl border transition-colors duration-500",
              isDarkMode 
                ? "bg-slate-900/50 backdrop-blur-sm border-slate-800 text-slate-300" 
                : "bg-white/50 backdrop-blur-sm border-slate-200 text-slate-800"
            )}
          >
            <h2 className={cn(
              "text-2xl font-semibold",
              isDarkMode ? "text-white" : "text-slate-800"
            )}>Chào mừng đến với MindDraw Studio</h2>
            <p className={isDarkMode ? "text-slate-400" : "text-slate-500"}>
              Công cụ tối ưu để quay video bài giảng và tạo sơ đồ tư duy chuyên nghiệp.
            </p>
            <div className={cn(
              "p-4 rounded-2xl text-sm font-medium",
              isDarkMode ? "bg-blue-900/30 text-blue-300" : "bg-blue-50 text-blue-700"
            )}>
              💡 Mẹo: Nhấp đúp để tạo khối mới!
            </div>
            <div className={cn(
              "grid grid-cols-2 gap-4 text-xs font-medium uppercase tracking-widest pt-4 border-t",
              isDarkMode ? "border-slate-800 text-slate-500" : "border-slate-100 text-slate-400"
            )}>
              <div className="flex flex-col gap-1">
                <span>V: Chọn</span>
                <span>P: Vẽ tay</span>
                <span>Z: Laser</span>
                <span>N: Vẽ khối</span>
              </div>
              <div className="flex flex-col gap-1">
                <span>T: Văn bản</span>
                <span>F: Vừa màn hình</span>
                <span>H: Ẩn/Hiện UI</span>
                <span>Space: Di chuyển</span>
              </div>
            </div>
            <p className="text-[10px] text-slate-400 italic">
              * Lăn chuột để Zoom. Giữ Space để Pan.
            </p>
          </motion.div>
        </div>
      )}
    </div>
  );
}

function ToolbarButton({ active, onClick, icon, label, showLabel, isDarkMode }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string, showLabel?: boolean, isDarkMode?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={cn(
        "p-3 rounded-xl transition-all flex items-center justify-center gap-2",
        active 
          ? (isDarkMode ? "bg-white text-slate-900 shadow-lg shadow-white/10" : "bg-slate-900 text-white shadow-lg shadow-slate-900/20")
          : (isDarkMode ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900")
      )}
    >
      {icon}
      {showLabel && <span className="text-xs font-bold pr-1">{label}</span>}
    </button>
  );
}

function ActionButton({ onClick, icon, label, disabled, isDarkMode }: { onClick: () => void, icon: React.ReactNode, label: string, disabled?: boolean, isDarkMode?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={cn(
        "p-3 rounded-xl transition-all flex items-center justify-center",
        disabled
          ? (isDarkMode ? "text-slate-700 cursor-not-allowed" : "text-slate-300 cursor-not-allowed")
          : (isDarkMode ? "text-slate-400 hover:bg-slate-800 hover:text-white" : "text-slate-500 hover:bg-slate-100 hover:text-slate-900")
      )}
    >
      {icon}
    </button>
  );
}

function MindMapNode({ node, isSelected, onSelect, onDrag, onDoubleClick, isSelectTool, isDarkMode }: { 
  node: NodeData, 
  isSelected: boolean, 
  onSelect: () => void, 
  onDrag: (e: any) => void,
  onDoubleClick: () => void,
  isSelectTool: boolean,
  isDarkMode: boolean
}) {
  const defaultBg = isDarkMode ? "#1e293b" : "white";
  const textColor = isDarkMode ? "#f8fafc" : "#1e293b";
  
  return (
    <Group
      x={node.x}
      y={node.y}
      draggable={isSelectTool}
      onDragEnd={onDrag}
      onClick={onSelect}
      onDblClick={onDoubleClick}
    >
      <Rect
        width={140}
        height={50}
        offsetX={70}
        offsetY={25}
        fill={node.bgColor || defaultBg}
        stroke={node.color}
        strokeWidth={2}
        cornerRadius={12}
        shadowBlur={isSelected ? 10 : 5}
        shadowColor={node.color}
        shadowOpacity={0.2}
      />
      <Text
        text={node.text}
        width={140}
        height={50}
        offsetX={70}
        offsetY={25}
        align="center"
        verticalAlign="middle"
        fontSize={14}
        fontFamily="Inter"
        fill={node.bgColor && node.bgColor !== "#ffffff" ? "#1e293b" : textColor}
      />
    </Group>
  );
}

function TextElement({ data, isSelected, onSelect, onDrag, onDoubleClick, isSelectTool, isDarkMode }: { 
  data: TextData, 
  isSelected: boolean, 
  onSelect: () => void, 
  onDrag: (e: any) => void,
  onDoubleClick: () => void,
  isSelectTool: boolean,
  isDarkMode: boolean
}) {
  const defaultColor = isDarkMode ? "#f8fafc" : data.color;
  
  return (
    <Group
      x={data.x}
      y={data.y}
      draggable={isSelectTool}
      onDragEnd={onDrag}
      onClick={onSelect}
      onDblClick={onDoubleClick}
    >
      <Text
        text={data.text}
        fontSize={data.fontSize}
        fontFamily="Inter"
        fill={data.color === "#000000" && isDarkMode ? "#f8fafc" : data.color}
        padding={10}
        opacity={isSelected ? 0.7 : 1}
      />
    </Group>
  );
}
