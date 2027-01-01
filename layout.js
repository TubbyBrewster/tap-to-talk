// The starting buttons. Each screen has 15 places, 5 across and 3 down, numbered 0 to 14.
// Rule 1: never change the place of a button that has already been published.
// A button either says its word, or says it and opens another screen.
const HOME_PLACE = 10; // bottom left, on every screen except the main page

const START_LAYOUT = {
  main: {
    name: 'Main page',
    buttons: {
      0: { word: 'Drink', picture: '🥤' },
      1: { word: 'I love you', picture: '❤️' },
      2: { word: 'Biscuit', picture: '🍪' },
      3: { word: 'Toilet', picture: '🚽' },
      4: { word: 'Kitchen', picture: '🍳', opens: 'kitchen' },
      5: { word: 'Breakfast', picture: '🥣' },
      6: { word: 'Dinner', picture: '🍽️' },
      7: { word: 'Hot chocolate', picture: '☕' },
      8: { word: 'Feelings', picture: '🙂', opens: 'feelings' },
      9: { word: 'Bathroom', picture: '🧼', opens: 'bathroom' },
      10: { word: 'Music', picture: '🎵' },
      13: { word: 'Family', picture: '👪', opens: 'family' },
      14: { word: 'School', picture: '🏫', opens: 'school' }
    }
  },
  kitchen: {
    name: 'Kitchen', colour: '#fbe3c0',
    buttons: {
      0: { word: 'Toast', picture: '🍞' },
      1: { word: 'Apple', picture: '🍎' },
      2: { word: 'Juice', picture: '🧃' }
    }
  },
  bathroom: {
    name: 'Bathroom', colour: '#cfe6f5',
    buttons: {
      0: { word: 'Toilet', picture: '🚽' },
      1: { word: 'Shower', picture: '🚿' },
      2: { word: 'Bath', picture: '🛁' }
    }
  },
  feelings: {
    name: 'Feelings', colour: '#e6dbf4',
    buttons: {
      0: { word: 'Happy', picture: '😀' },
      1: { word: 'Sad', picture: '😢' },
      2: { word: 'Tired', picture: '😴' },
      3: { word: 'It hurts', picture: '🤕' }
    }
  },
  family: {
    name: 'Family', colour: '#f7d6da',
    buttons: {
      0: { word: 'Grandma', picture: '👵' },
      1: { word: 'Granddad', picture: '👴' }
    }
  },
  school: { name: 'School', colour: '#d3ebd0', buttons: {} }
};
