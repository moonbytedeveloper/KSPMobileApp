import React, { useMemo, useState, useEffect, useRef } from 'react';
import { StyleSheet, View, Text, TouchableOpacity, TextInput, ScrollView } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { rf, wp, hp } from '../../utils/responsive';
import { COLORS,SPACING,RADIUS } from '../../screens/styles/styles';

const statusStyleMap = {
  Pending: { fg: '#92400e', bg: '#fef3c7' },
  Approved: { fg: '#065f46', bg: '#d1fae5' },
  Rejected: { fg: '#991b1b', bg: '#fee2e2' },
  Submitted: { fg: '#1e3a8a', bg: '#dbeafe' },
};

const Chevron = ({ rotated }) => (
  <Svg width={rf(4.5)} height={rf(4.5)} viewBox="0 0 16 16" fill="#64748b" style={{ transform: [{ rotate: rotated ? '180deg' : '0deg' }] }}>
    <Path fillRule="evenodd" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z" />
  </Svg>
);

const Dot = ({ color }) => (
  <View style={[styles.dot, { backgroundColor: color }]} />
);

const parseDateSafe = (maybeDate) => {
  if (!maybeDate) return null;
  try {
    // Handle both dd-MMM-yyyy (e.g., 01-Nov-2025) and yyyy-mm-dd formats
    if (typeof maybeDate === 'string') {
      const s = maybeDate.trim();
      const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      
      // Try dd-MMM-yyyy format first
      const m1 = s.match(/^([0-3]?\d)-([A-Za-z]{3})-(\d{4})$/);
      if (m1) {
        const day = parseInt(m1[1], 10);
        const monIdx = MONTHS_SHORT.map(x => x.toLowerCase()).indexOf(m1[2].toLowerCase());
        const year = parseInt(m1[3], 10);
        if (monIdx >= 0) {
          const d = new Date(year, monIdx, day);
          if (!isNaN(d.getTime())) return d;
        }
      }
      
      // Try yyyy-mm-dd format
      const m2 = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m2) {
        const year = parseInt(m2[1], 10);
        const monIdx = parseInt(m2[2], 10) - 1;
        const day = parseInt(m2[3], 10);
        const d = new Date(year, monIdx, day);
        if (!isNaN(d.getTime())) return d;
      }
    }
    
    // Fallback to standard Date parsing
    const d = new Date(maybeDate);
    if (!isNaN(d.getTime())) return d;
    return null;
  } catch (_) {
    return null;
  }
};

// Format date to yyyy-mm-dd using local time (not UTC) to avoid timezone issues
const formatDateKey = (date) => {
  const d = new Date(date);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

const formatDayLabel = (date) => {
  const d = new Date(date);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()];
  return `${wk}\n(${dd}/${mm})`;
};

const normalizeDateKey = (value) => {
  if (!value) return '';
  const parsed = parseDateSafe(value);
  if (parsed) return formatDateKey(parsed);
  if (typeof value === 'string') return value.trim();
  return '';
};

// Minimal formatter - let user type manually, just clean up invalid characters
const formatDisplayTime = (text) => {
  // Return empty string if input is empty
  if (!text || text.trim() === '') return '';
  
  // Allow user to type manually - just remove invalid characters except digits and colon
  // User can type: "1", "1:30", "12:45", "23:59", etc.
  const cleaned = String(text).replace(/[^\d:]/g, '');
  
  // Limit to reasonable length (max 5 chars: "23:59")
  if (cleaned.length > 5) {
    return cleaned.slice(0, 5);
  }
  
  return cleaned;
};

const parseDisplayToHhMm = (text) => {
  if (!text) return { h: 0, m: 0 };
  const match = String(text).match(/^(\d{1,2})(?::(\d{1,2}))?$/);
  if (!match) return { h: 0, m: 0 };
  let h = Math.max(0, parseInt(match[1] || '0', 10) || 0);
  let m = Math.max(0, parseInt(match[2] || '0', 10) || 0);
  
  // Limit hours to maximum 23
  if (h > 23) h = 23;
  // Cap minutes at 60
  if (m > 60) m = 59;
  
  return { h, m };
};

const sumHhMm = (records) => {
  const totalMin = Object.values(records).reduce((acc, v) => {
    const { h, m } = parseDisplayToHhMm(v);
    return acc + h * 60 + m;
  }, 0);
  const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
  const mm = String(totalMin % 60).padStart(2, '0');
  return `${hh}:${mm}`;
};

const TimesheetItem = ({ item, isActive, onToggle, onSave, onDelete, onDayHoursFilled, isSelectionMode, isSelected, onLongPress, onSelect, leaveData = [], timesheetStatus }) => {
  const statusStyles = statusStyleMap[item.status] || statusStyleMap.Pending;
  const [isEditing, setIsEditing] = useState(false);
  const [timeErrors, setTimeErrors] = useState({}); // Track validation errors per day
  //  console.log(item.taskName);
  // Check if editing is allowed based on timesheet status
  const isEditAllowed = timesheetStatus === 'Rejected' || timesheetStatus === 'Pending';
  
  // Check if delete is allowed - only for Pending status or new items
  const isDeleteAllowed = timesheetStatus === 'Pending' || timesheetStatus === 'Rejected';
  const from = parseDateSafe(item.fromDate);
  const to = parseDateSafe(item.toDate);

  const daysInRange = useMemo(() => {
    const isApprovedOrSubmitted = timesheetStatus === 'Approved' || timesheetStatus === 'Submitted';
    
    // For approved/submitted timesheets, use actual dates from the data
    if (isApprovedOrSubmitted && item.lines && item.lines.length > 0) {
      const uniqueDates = new Set();
      item.lines.forEach(line => {
        const lineDate = line.Date_of_Task || line.Date;
        if (lineDate) {
          const parsedDate = parseDateSafe(lineDate);
          if (parsedDate) {
            uniqueDates.add(formatDateKey(parsedDate));
          }
        }
      });
      
      // Convert back to Date objects and sort
      return Array.from(uniqueDates)
        .map(dateKey => parseDateSafe(dateKey))
        .filter(date => date !== null)
        .sort((a, b) => a - b);
    }
    
    // For pending/rejected timesheets, use the date range
    if (!from || !to) return [];
    const list = [];
    const cur = new Date(from);
    while (cur <= to) {
      list.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
      if (list.length > 31) break; // safety guard
    }
    return list;
  }, [from, to, timesheetStatus, item.lines]);

  const initialDayMap = useMemo(() => {
    const base = {};
    daysInRange.forEach((d) => {
      const key = formatDateKey(d);
      base[key] = '';
    });
    return base;
  }, [daysInRange]);

  // Initialize perDayHours with line data for current date range
  const initializePerDayHours = useMemo(() => {
    const base = { ...initialDayMap };
    if (item.lines && item.lines.length > 0) {
      // For approved/submitted timesheets, show all data regardless of date range
      const isApprovedOrSubmitted = timesheetStatus === 'Approved' || timesheetStatus === 'Submitted';
      
      item.lines.forEach(line => {
        const lineDate = line.Date_of_Task || line.Date;
        if (lineDate) {
          const dateKey = normalizeDateKey(lineDate);
          if (!dateKey) return;
          const lineDateObj = parseDateSafe(dateKey);
          
          // For approved/submitted timesheets, ignore date range filter
          const shouldInclude = isApprovedOrSubmitted 
            ? (line.Hours && line.Hours !== '00:00' && lineDateObj)
            : (line.Hours && line.Hours !== '00:00' && lineDateObj && from && to && lineDateObj >= from && lineDateObj <= to);
            
          if (shouldInclude) {
            base[dateKey] = line.Hours;
          }
        }
      });
    }
    return base;
  }, [initialDayMap, item.lines, from, to, timesheetStatus]);

  const [perDayHours, setPerDayHours] = useState(initializePerDayHours);
  const computedTotal = useMemo(() => sumHhMm(perDayHours), [perDayHours]);

  // Track previous date range and lines to detect actual changes
  const prevDateRangeRef = useRef(from && to ? `${formatDateKey(from)}-${formatDateKey(to)}` : '');
  const prevLinesHashRef = useRef('');

  // Reset perDayHours when date range or line data actually changes
  useEffect(() => {
    if (!from || !to) return;
    
    const currentRange = `${formatDateKey(from)}-${formatDateKey(to)}`;
    // Create a simple hash of line data to detect changes
    const linesHash = item.lines ? item.lines.map(l => `${normalizeDateKey(l.Date_of_Task || l.Date)}-${l.Hours}`).join('|') : '';
    const rangeChanged = prevDateRangeRef.current !== currentRange;
    const linesChanged = prevLinesHashRef.current !== linesHash;
    
    if (rangeChanged || linesChanged) {
      if (rangeChanged) {
        prevDateRangeRef.current = currentRange;
      }
      if (linesChanged) {
        prevLinesHashRef.current = linesHash;
      }
      
      // Update with new initialized data (includes line data prefilling)
      // Use initializePerDayHours which is already memoized
      setPerDayHours(initializePerDayHours);
      if (rangeChanged) {
        setTimeErrors({}); // Clear errors when dates change
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to, item.lines]);

  // Function to check if a date is a leave day
  const isLeaveDay = (date) => {
    if (!leaveData || leaveData.length === 0) return false;
    const dateStr = formatDateKey(date);
    const isLeave = leaveData.some(leave => {
      const leaveDate = leave.LeaveDate;
      if (!leaveDate) return false;
      // Handle both date formats: '2025-10-15T00:00:00' and '2025-10-15'
      const leaveDateStr = leaveDate.includes('T') ? leaveDate.split('T')[0] : leaveDate;
      return leaveDateStr === dateStr;
    });
    
    // Debug logging for leave day detection
    if (isLeave) {
      console.log('🏖️ [TimesheetItem] Leave day detected:', {
        date: dateStr,
        leaveData: leaveData.map(l => ({ date: l.LeaveDate, weekday: l.WeekdayName }))
      });
    }
    
    return isLeave;
  };

  // Delete is handled by the screen via a bottom sheet

  const StatusBadge = ({ label = 'Pending' }) => {
    const palette = {
      Pending: { bg: COLORS.warningBg, color: COLORS.warning, border: COLORS.warning },
      Approved: { bg: COLORS.successBg, color: COLORS.success, border: COLORS.success },
      Rejected: { bg: COLORS.dangerBg, color: COLORS.danger, border: COLORS.danger },
    };
    const theme = palette[label] || palette.Pending;

    return (
      <View style={[styles.badge, { backgroundColor: theme.bg, borderColor: theme.border }]}>
        <Text style={[styles.badgeText, { color: theme.color }]}>{label}</Text>
      </View>
    );
  };

  return (
    <View style={[styles.container, isSelected && styles.selectedContainer]}>
      <TouchableOpacity 
        onPress={isSelectionMode ? onSelect : onToggle} 
        onLongPress={onLongPress}
        style={[styles.header, isSelected && styles.selectedHeader]} 
        activeOpacity={0.85}
      >
        <View style={styles.headerLeft}>
          {isSelectionMode && (
            <View style={[styles.selectionIndicator, isSelected && styles.selectedIndicator]}>
              {isSelected && <Text style={styles.checkmark}>✓</Text>}
            </View>
          )}
          {!isSelectionMode && <Dot color={statusStyles.fg} />}
          <View style={{ maxWidth: wp(52) }}>
            <Text style={styles.headerLabel}>Project</Text>
            <Text style={styles.headerValue} numberOfLines={isActive ? undefined : 1}>{item.projectName}</Text> 
          </View>
        </View>
        <View style={styles.headerRight}>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.headerLabel}>Total Hours</Text>
            <Text style={styles.headerValue}>{computedTotal || item.totalHours}</Text>
          </View>
          {!isSelectionMode && <Chevron rotated={isActive} />}
        </View>
      </TouchableOpacity>

      {isActive && (
        <View style={styles.body}>
          <View style={styles.row}> 
            <Text style={styles.rowLabel}>Project Task</Text>
            <Text style={styles.rowValue}>{item.projectTask}</Text>
          </View><View style={styles.row}> 
            <Text style={styles.rowLabel}>From</Text>
            <Text style={styles.rowValue}>{item.fromDate}</Text>
          </View>
          <View style={styles.row}> 
            <Text style={styles.rowLabel}>To</Text>
            <Text style={styles.rowValue}>{item.toDate}</Text>
          </View>
          <View style={styles.row}> 
            <Text style={styles.rowLabel}>Status</Text>
            <StatusBadge label={item.status || '-'} />
          </View>

          <View style={styles.separator} />

          {!isEditAllowed && timesheetStatus === 'Submitted' && (
            <View style={styles.disabledMessage}>
              <Text style={styles.disabledMessageText}>
                This timesheet has been submitted and cannot be edited until it is rejected by the approver.
              </Text>
            </View>
          )}

          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={[styles.buttonPositive, !isEditAllowed && styles.buttonDisabled]}
              onPress={() => {
                if (!isEditAllowed) return;
                if (isEditing) {
                  setIsEditing(false);
                  onSave && onSave(item.id, perDayHours, computedTotal);
                } else {
                  setIsEditing(true);
                }
              }}
              disabled={!isEditAllowed}
            >
              <Text style={[styles.buttonPositiveText, !isEditAllowed && styles.buttonDisabledText]}>
                {isEditing ? 'Save' : 'Edit'}
              </Text>
            </TouchableOpacity>
            {!!onDelete && isDeleteAllowed && (
              <TouchableOpacity style={styles.buttonNegative} onPress={() => onDelete && onDelete(item.id)}>
                <Text style={styles.buttonNegativeText}>Delete</Text>
              </TouchableOpacity>
            )}
          </View>

          {daysInRange.length > 0 && (
            <View style={{ marginTop: hp(1) }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {daysInRange.map((d) => {
                  const key = formatDateKey(d);
                  const val = perDayHours[key] ?? '';
                  const isLeave = isLeaveDay(d);
                  
                  // Find line data for this date
                  const lineData = item.lines?.find(line => {
                    const lineDate = line.Date_of_Task || line.Date;
                    if (!lineDate) return false;
                    return normalizeDateKey(lineDate) === key;
                  });
                  
                  return (
                    <View key={key} style={[styles.dayCell, isLeave && styles.leaveDayCell]}>
                      <Text style={[styles.dayLabel, isLeave && styles.leaveDayLabel]}>{formatDayLabel(d)}</Text>
                      {isLeave ? (
                        <View style={styles.leaveDayContainer}>
                          <Text style={styles.leaveDayText}>Leave</Text>
                        </View>
                      ) : isEditing ? (
                        <View>
                          {timeErrors[key] && (
                            <Text style={styles.errorText}>{timeErrors[key]}</Text>
                          )}
                          <TextInput
                            value={val}
                            onChangeText={(t) => {
                              // Allow empty input - don't format if empty
                              const v = t.trim() === '' ? '' : formatDisplayTime(t);
                              
                              // Validate time format and range
                              let error = '';
                              if (v && v.trim() !== '') {
                                const match = v.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
                                if (match) {
                                  const hours = parseInt(match[1], 10) || 0;
                                  const minutes = parseInt(match[2] || '0', 10) || 0;
                                  
                                  // Check if time exceeds 23:59
                                  if (hours > 23 || (hours === 23 && minutes > 59)) {
                                    error = 'Please enter time in 24 hour HH:MM format';
                                  } else if (minutes > 59) {
                                    error = 'Please enter time in 24 hour HH:MM format';
                                  }
                                }
                              }
                              
                              // Update error state
                              setTimeErrors(prev => ({
                                ...prev,
                                [key]: error
                              }));
                              
                              setPerDayHours((prev) => {
                                const next = { ...prev, [key]: v };
                                return next;
                              });
                              if (onDayHoursFilled && !error && /^\d{2}:\d{2}$/.test(v)) {
                                onDayHoursFilled(item.id, key, v);
                              }
                            }}
                            editable={isEditing && isEditAllowed}
                            keyboardType="default"
                            style={[
                              styles.hoursInput, 
                              !isEditAllowed && styles.inputDisabled,
                              timeErrors[key] && styles.hoursInputError
                            ]}
                            placeholder="HH:MM"
                            placeholderTextColor="#9ca3af"
                            returnKeyType="done"
                            onSubmitEditing={() => {
                              const current = perDayHours[key];
                              if (current && current.trim() !== '') {
                                // Validate hours and minutes
                                const match = current.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
                                if (match) {
                                  let hours = parseInt(match[1], 10) || 0;
                                  let minutes = parseInt(match[2] || '0', 10) || 0;
                                  
                                  let error = '';
                                  // Check if time exceeds 23:59
                                  if (hours > 23 || (hours === 23 && minutes > 59)) {
                                    error = 'Please enter time in 24 hour HH:MM format';
                                    // Cap at 23:59
                                    hours = 23;
                                    minutes = 59;
                                  } else if (minutes > 59) {
                                    error = 'Please enter time in 24 hour HH:MM format';
                                    minutes = 59;
                                  }
                                  
                                  // Normalize for API (HH:MM format with padding)
                                  const normalizedForApi = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
                                  
                                  // Keep display format (preserve single digit hours like 1:00)
                                  const displayTime = `${hours}:${String(minutes).padStart(2, '0')}`;
                                  
                                  // Update error state
                                  setTimeErrors(prev => ({
                                    ...prev,
                                    [key]: error
                                  }));
                                  
                                  // Update with display format (preserve user's input style)
                                  if (displayTime !== current && !error) {
                                    setPerDayHours(prev => ({
                                      ...prev,
                                      [key]: displayTime
                                    }));
                                  }
                                  
                                  // Open description sheet if time is valid (send normalized format to API)
                                  if (onDayHoursFilled && !error) {
                                    onDayHoursFilled(item.id, key, normalizedForApi);
                                  }
                                } else if (onDayHoursFilled && current) {
                                  // Try to open even if format is not perfect
                                  onDayHoursFilled(item.id, key, current);
                                }
                              }
                            }}
                            onBlur={() => {
                              const current = perDayHours[key];
                              if (current && current.trim() !== '') {
                                // Validate hours and minutes
                                const match = current.match(/^(\d{1,2})(?::(\d{1,2}))?$/);
                                if (match) {
                                  let hours = parseInt(match[1], 10) || 0;
                                  let minutes = parseInt(match[2] || '0', 10) || 0;
                                  
                                  let error = '';
                                  // Check if time exceeds 23:59
                                  if (hours > 23 || (hours === 23 && minutes > 59)) {
                                    error = 'Please enter time in 24 hour HH:MM format';
                                    // Cap at 23:59
                                    hours = 23;
                                    minutes = 59;
                                  } else if (minutes > 59) {
                                    error = 'Please enter time in 24 hour HH:MM format';
                                    minutes = 59;
                                  }
                                  
                                  // Normalize for API (HH:MM format with padding)
                                  const normalizedForApi = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
                                  
                                  // Keep display format (preserve single digit hours like 1:00)
                                  const displayTime = `${hours}:${String(minutes).padStart(2, '0')}`;
                                  
                                  // Update error state
                                  setTimeErrors(prev => ({
                                    ...prev,
                                    [key]: error
                                  }));
                                  
                                  // Update with display format (preserve user's input style)
                                  if (displayTime !== current && !error) {
                                    setPerDayHours(prev => ({
                                      ...prev,
                                      [key]: displayTime
                                    }));
                                  }
                                  
                                  // Send normalized format to API
                                  if (onDayHoursFilled && !error) {
                                    onDayHoursFilled(item.id, key, normalizedForApi);
                                  }
                                } else if (onDayHoursFilled) {
                                  onDayHoursFilled(item.id, key, current);
                                }
                              } else {
                                // Clear error if input is empty
                                setTimeErrors(prev => {
                                  const next = { ...prev };
                                  delete next[key];
                                  return next;
                                });
                              }
                            }}
                          />
                        </View>
                      ) : (
                        <View style={styles.hoursDisplayContainer}>
                          <Text style={styles.hoursDisplay}>
                            {val || lineData?.Hours || '00:00'}
                          </Text>
                          {lineData?.Remark ? (
                            <Text style={styles.descriptionDisplay} numberOfLines={2}>
                              {lineData.Remark}
                            </Text>
                          ) : null}
                        </View>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
              <View style={{ alignItems: 'flex-end', marginTop: hp(1) }}>
                <Text style={styles.totalText}>
                  Total: {isEditing ? computedTotal : item.totalHours}
                </Text>
              </View>
            </View>
          )}

          {/* Inline confirmation removed; screen shows a single bottom sheet */}
        </View>
      )}
    </View>
  );
};

export default TimesheetItem;

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f8fafc',
    borderRadius: wp(3),
    marginBottom: hp(1.5),
    shadowColor: '#000',
    shadowOffset: { width: 0, height: hp(0.2) },
    shadowOpacity: 0.1,
    shadowRadius: hp(0.4),
    elevation: 2,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor:'#eee',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: hp(2),
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  badge: {
    borderWidth: 1,
    paddingVertical: hp(0.2),
    paddingHorizontal: SPACING.sm,
    borderRadius: RADIUS.md,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '600',
    padding: 1
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  dot: {
    width: wp(4.5),
    height: wp(4.5),
    borderRadius: wp(2.25),
    marginRight: wp(2),
  },
  headerLabel: {
    fontSize: rf(3),
    fontWeight: '500',
    color: '#94a3b8', 
  },
  headerValue: {
    fontSize: rf(3.5),
    fontWeight: '600',
    color: '#334155',
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: wp(2.5),
  },
  dayCell: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: wp(2),
    padding: wp(2),
    marginRight: wp(2),
    width: wp(22),
  },
  dayLabel: {
    textAlign: 'center',
    color: '#6b7280',
    fontSize: rf(2.6),
    marginBottom: hp(0.6),
  },
  hoursInput: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: wp(2),
    paddingVertical: hp(0.8),
    textAlign: 'center',
    fontSize: rf(3.2),
    color: '#111827',
  },
  hoursInputError: {
    borderColor: '#ef4444',
    borderWidth: 2,
  },
  errorText: {
    color: '#ef4444',
    fontSize: rf(2.4),
    marginBottom: hp(0.4),
    textAlign: 'center',
    fontWeight: '500',
  },
  totalText: {
    fontSize: rf(3.2),
    fontWeight: '700',
    color: '#111827',
  },
  body: {
    padding: hp(2),
    backgroundColor: '#f8fafc',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: hp(1.3),
  },
  rowLabel: {
    fontSize: rf(3),
    fontWeight: '500',
    color: '#94a3b8', 
  },
  rowValue: {
    fontSize: rf(3.5),
    fontWeight: '600',
    color: '#334155',
    textAlign: 'right',
    maxWidth: '50%'
  },
  statusPill: {
    paddingVertical: hp(0.5),
    paddingHorizontal: wp(2.5),
    borderRadius: wp(5),
    fontSize: rf(3),
    fontWeight: '600',
  },
  separator: {
    borderBottomColor: '#e2e8f0',
    borderBottomWidth: hp(0.3),
    marginVertical: hp(0.7),
  },
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: hp(1.5),
    marginHorizontal: -wp(1.2),
  },
  buttonNeutral: {
    flex: 1,
    paddingVertical: hp(1.2),
    paddingHorizontal: wp(2.5),
    borderRadius: wp(2.5),
    borderWidth: 1,
    borderColor: '#c8c811ff',
    marginHorizontal: wp(1),
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPositive: {
    flex: 1,
    paddingVertical: hp(1.2),
    paddingHorizontal: wp(3),
    borderRadius: wp(2.5),
    borderWidth: 1,
    borderColor: '#07b807ff',
    marginHorizontal: wp(1),
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonNegative: {
    flex: 1,
    paddingVertical: hp(1.2),
    paddingHorizontal: wp(2.2),
    borderRadius: wp(2.5),
    borderWidth: 1,
    borderColor: '#FF0000',
    marginHorizontal: wp(1),
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonNeutralText: {
    color: '#c8c811ff',
    fontSize: rf(3),
    fontWeight: '800',
    textAlign: 'center'
  },
  buttonPositiveText: {
    color: '#07b807ff',
    fontSize: rf(3),
    fontWeight: '600',
    textAlign: 'center'
  },
  buttonNegativeText: {
    color: '#FF0000',
    fontSize: rf(3),
    fontWeight: '600',
    textAlign: 'center'
  },
  inlineConfirm: {
    marginTop: hp(1.5),
    padding: hp(1.2),
    backgroundColor: '#fff7ed',
    borderRadius: wp(2),
    borderWidth: 1,
    borderColor: '#fed7aa',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  confirmText: {
    color: '#7c2d12',
    fontSize: rf(2.8),
    fontWeight: '500',
  },
  smallPill: {
    paddingVertical: hp(0.6),
    paddingHorizontal: wp(2.5),
    borderRadius: wp(5),
    marginLeft: wp(2),
  },
  smallPillText: {
    fontSize: rf(2.6),
    fontWeight: '600',
  },
  hoursDisplayContainer: {
    alignItems: 'center',
  },
  hoursDisplay: {
    fontSize: rf(3.2),
    fontWeight: '700',
    color: '#059669',
    backgroundColor: '#d1fae5',
    paddingHorizontal: wp(2),
    paddingVertical: hp(0.3),
    borderRadius: wp(1.5),
    marginBottom: hp(0.5),
  },
  descriptionDisplay: {
    fontSize: rf(2.2),
    color: '#6b7280',
    textAlign: 'center',
    lineHeight: rf(2.6),
  },
  selectedContainer: {
    borderColor: '#3b82f6',
    borderWidth: 2,
    backgroundColor: '#eff6ff',
  },
  selectedHeader: {
    backgroundColor: '#dbeafe',
  },
  selectionIndicator: {
    width: wp(5),
    height: wp(5),
    borderRadius: wp(2.5),
    borderWidth: 2,
    borderColor: '#d1d5db',
    marginRight: wp(2),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  selectedIndicator: {
    borderColor: '#3b82f6',
    backgroundColor: '#3b82f6',
  },
  checkmark: {
    color: '#fff',
    fontSize: rf(3),
    fontWeight: 'bold',
  },
  leaveDayCell: {
    backgroundColor: '#fef3c7',
    borderColor: '#f59e0b',
    borderWidth: 2,
  },
  leaveDayLabel: {
    color: '#92400e',
    fontWeight: '600',
  },
  leaveDayContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: hp(0.8),
    backgroundColor: '#fbbf24',
    borderRadius: wp(2),
  },
  leaveDayText: {
    fontSize: rf(2.8),
    fontWeight: '700',
    color: '#92400e',
    textAlign: 'center',
  },
  buttonDisabled: {
    backgroundColor: '#f3f4f6',
    borderColor: '#d1d5db',
    opacity: 0.6,
  },
  buttonDisabledText: {
    color: '#9ca3af',
  },
  inputDisabled: {
    backgroundColor: '#f9fafb',
    borderColor: '#e5e7eb',
    color: '#9ca3af',
  },
  disabledMessage: {
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#f59e0b',
    borderRadius: wp(2),
    padding: hp(1.2),
    marginBottom: hp(1),
  },
  disabledMessageText: {
    fontSize: rf(3),
    color: '#92400e',
    textAlign: 'center',
    fontWeight: '500',
  },
}); 