import React, { useState, useEffect } from "react";

interface TagListProps {
  items?: string[];
  colorClass?: string; // Optional: for custom color
  deleteable?: boolean;
  onDelete?: (item: string) => void;
  deletedItems?: string[];
  clickable?: boolean; // New: make tags clickable
  onClick?: (item: string) => void; // New: callback when tag is clicked
  max?: number; // Show at most this many, then a "+N" counter with the rest on hover
}

const TagList: React.FC<TagListProps> = ({ items = [], colorClass, deleteable = false, onDelete, deletedItems = [], clickable = false, onClick, max }) => {
  const [localItems, setLocalItems] = useState(items);

  // Update local items when props change
  useEffect(() => {
    setLocalItems(items);
  }, [items]);

  const handleDelete = (itemToDelete: string) => {
    setLocalItems(prev => prev.filter(item => item !== itemToDelete));
    onDelete?.(itemToDelete); // Call parent callback if provided
  };

  const handleTagClick = (item: string, event: React.MouseEvent) => {
    if (clickable && onClick) {
      event.stopPropagation(); // Prevent row click when clicking on tag
      onClick(item);
    }
  };

  return (
    <div className="flex flex-wrap gap-1">
      {(max ? localItems.slice(0, max) : localItems).map((item, idx) => {
        const isDeleted = deletedItems.includes(item);
        return (
          <span
            key={idx}
            className={`inline-flex items-center whitespace-nowrap text-xs font-medium px-1.5 py-0.5 rounded-md ring-1 ring-inset transition-colors ${
              clickable ? 'cursor-pointer hover:brightness-95' : 'cursor-default'
            } ${
              isDeleted
                ? 'bg-gray-100 text-gray-400 ring-gray-300 line-through'
                : colorClass || 'bg-[var(--color-primary-light)] text-[var(--color-primary-dark)] ring-red-700/15'
            }`}
            onClick={(e) => handleTagClick(item, e)}
          >
            {item}
            {deleteable && !isDeleted && (
              <button 
                className="ml-2 hover:text-red-600 transition-all duration-200 hover:scale-110" 
                onClick={() => handleDelete(item)}
              >
                &times;
              </button>
            )}
          </span>
        );
      })}
      {max !== undefined && localItems.length > max && (
        <span
          className="inline-flex items-center text-xs px-1.5 py-0.5 rounded-md text-[var(--color-muted)] ring-1 ring-inset ring-[var(--color-border)]"
          title={localItems.slice(max).join(', ')}
          dir="ltr"
        >
          +{localItems.length - max}
        </span>
      )}
    </div>
  );
};

export default TagList;