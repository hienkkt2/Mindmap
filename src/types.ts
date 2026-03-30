export type Tool = 'select' | 'pen' | 'rect' | 'circle' | 'text' | 'node' | 'connection' | 'laser';

export interface Point {
  x: number;
  y: number;
}

export interface NodeData {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  bgColor?: string;
  type: 'node';
}

export interface ConnectionData {
  id: string;
  fromId: string;
  toId: string;
  color: string;
  type: 'connection';
}

export interface TextData {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  type: 'text';
}

export interface DrawingLine {
  id: string;
  points: number[];
  color: string;
  strokeWidth: number;
  type: 'line';
}

export interface ShapeData {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  radius?: number;
  color: string;
  type: 'rect' | 'circle';
}

export type Element = NodeData | ConnectionData | DrawingLine | ShapeData | TextData;
